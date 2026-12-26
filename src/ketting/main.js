// Ketting: kralen uit de voorraad slepen in de volgorde die je wilt; elke kraal
// geeft zijn resultaat door aan de volgende. Alles lokaal in de browser.
import "./style.css";
import JSZip from "jszip";
import { $, BASE, VERSION, setStatus, setProgress, netSummary, volgNetwerk, verouderd, VEROUDERD_TEKST } from "../ui.js";
import { MODULES, GROEPEN, RECEPTEN, SLEUTELS, byId, startpakket, llmInstelling, kiesLlm, claudeInstelling, zetClaude, CLAUDE_MODELLEN, VOORBEELD_SJABLOON, stemInstelling, STEMMEN, kiesStem, ontgrendelToestelstem, toestelstem, KNIPSTANDEN, knipInstelling, kiesKnip, TESTOPDRACHTEN, testInstelling, kiesTest, eigenInstelling, zetEigen } from "./modules.js";
import { PLAATSHOUDER as CODE, voegLijstenSamen, zetTerug } from "./codes.js";
import { fileToText } from "../engine.js";
import { t, taal, tl } from "../i18n.js";
import { stroomlaag } from "./stroom.js";
import { hashVanData, dataVanHash } from "../korfdeel.js";
import { schoneOpties, metStandaard, beschrijfOpties } from "./opties.js";
import { optiePaneel } from "./optiepaneel.js";
const LOC = taal === "en" ? "en-GB" : "nl-NL";
import { fmt, grootte, geheugen, zetZuinig, geefAllesVrij, imageToPixels } from "../engine.js";
// Kralen zonder model: die kosten geen geheugen en hoeven op een iPhone geen schone pagina.
const LICHT = new Set(["actiepunten", "claude", "claude-app", "terugzetten"]);
let vuil = false;   // heeft deze pagina al een model geladen? (begint na elke herlaadbeurt weer op nee)

import { bewaar } from "../export.js";
import { spoor, spoorStart, spoorVervolg, spoorPauze, spoorKlaar, vorigeKeer, spoorWeg, spoorTekst } from "../spoor.js";
import { archiefInstelling, zetArchief, bewaarSessie, haalSessie, wisSessie, wisAlles, lijst, ruimOp, ruimte, alsZip, uitZip, bewaarVervolg, haalVervolg, wisVervolg } from "./archief.js";

const ICOON = { lezen: "📄", luisteren: "🎙️", kijken: "📷", begrijpen: "🔍", schrijven: "✍️", vertalen: "🌐", spreken: "🔊", samen: "🤝", buiten: "☁️", test: "🧪" };
const kleur = Object.fromEntries(GROEPEN.map(([id, , c]) => [id, c]));

// De korf: elke werkbij zit in een vakje van een zeshoekig raster (oneven rijen schuiven een half vakje op).
// Een vakje is { id, r, c, bron: ["in" | vakje, ...], auto, opties? } (opties: wat deze bij zelf meekreeg, zie bijopties.js). De lijst staat altijd in uitvoeringsvolgorde: een bij
// haalt alleen honing uit bijen die vóór hem staan. auto: de bron volgt de buren (links, anders erboven); kiest de
// gebruiker zelf een bron (＋), dan blijft die staan, ook als de bij verhuist.
let cellen = [];
let koppel = null;     // het vakje dat er een bron bij krijgt (＋)
let doelVak = null;    // gekozen leeg vakje { r, c }: de volgende bij uit de zwerm landt daar
let instel = null;     // de bij waarvan het paneel met instellingen openstaat (⚙)
let actief = null;     // de aangetikte bij: alleen die toont zijn pijltjes en knoppen
let zicht = { x: 24, y: 16, z: 1 };   // de korf als kaart: verschuiving in px en zoom
let laatst = null;     // de laatst geplaatste bij: zonder gekozen vakje komt de volgende rechts daarvan
let invoer = { file: null, tekst: "", vraag: "" };
let uitkomsten = [];   // per vakje, in uitvoeringsvolgorde: { id, ok, samenvatting, pakket (de toegevoegde velden), ms }
let bezig = false, recorder = null, chunks = [], stopNet = () => {};

// --- Zwerm (de voorraad werkbijen) -----------------------------------------------------
function tekenVoorraad() {
  const v = $("voorraad"); v.replaceChildren();
  for (const [gid, gnaam, c] of GROEPEN) {
    const sec = document.createElement("section"); sec.className = "groep"; sec.style.setProperty("--c", c);
    sec.innerHTML = `<h3><span class="ic">${ICOON[gid]}</span>${gnaam}</h3>`;
    for (const m of MODULES.filter((x) => x.groep === gid)) {
      const k = document.createElement("div"); k.className = "kraal" + (m.komt ? " komt" : ""); k.draggable = true; k.dataset.id = m.id; k.title = m.uitleg;
      k.innerHTML = `<span class="bol">${ICOON[gid]}</span><span class="naam">${m.naam}</span><span class="lev">${m.lev}</span>${m.komt ? `<span class="chip">${tl("komt", "coming")}</span>` : ""}<span class="io">${m.in.map((s) => SLEUTELS[s]).join(" + ") || "–"} → ${m.out.map((s) => SLEUTELS[s]).join(", ") || tl("oordeel", "verdict")}</span>`;
      k.ondragstart = (e) => { e.dataTransfer.setData("text/plain", "add:" + m.id); e.dataTransfer.effectAllowed = "copy"; };
      k.onclick = () => { const p = doelVak ?? volgendVak(); zet(m.id, p.r, p.c); };
      sec.append(k);
    }
    v.append(sec);
  }
}

// --- Korf: plaatsen, verschuiven, bronnen ---------------------------------------------------
const bijOp = (r, c) => cellen.find((x) => x.r === r && x.c === c);
const leesvolgorde = (a, b) => a.r - b.r || a.c - b.c;
/** Hangt a (via zijn bronnen) af van b? Dan mag b geen honing uit a halen. */
function hangtAf(a, b) {
  const gezien = new Set(), stapel = [a];
  while (stapel.length) { const x = stapel.pop(); if (x === b) return true; if (gezien.has(x)) continue; gezien.add(x); for (const y of x.bron) if (y !== "in") stapel.push(y); }
  return false;
}
/** De buren waar een bij honing uit haalt: eerst links, dan de twee vakjes erboven. */
function buurBron(cel) {
  const o = cel.r & 1, kandidaten = [bijOp(cel.r, cel.c - 1), bijOp(cel.r - 1, cel.c + o), bijOp(cel.r - 1, cel.c - 1 + o)];
  for (const b of kandidaten) if (b && b !== cel && !hangtAf(b, cel)) return b;
  return "in";
}
/** Uitvoeringsvolgorde: eerst wat geen bron in de korf heeft, verder in leesvolgorde. */
function ordenen() {
  const uit = [], klaar = new Set(), rest = [...cellen].sort(leesvolgorde);
  while (rest.length) {
    let i = rest.findIndex((x) => x.bron.every((b) => b === "in" || klaar.has(b))); if (i < 0) i = 0;
    const [x] = rest.splice(i, 1); uit.push(x); klaar.add(x);
  }
  cellen = uit;
}
/** Rij en kolom weer vanaf 0 laten beginnen; een oneven verschuiving van de rijen zou het raster scheef trekken. */
function normaliseer() {
  if (!cellen.length) return;
  let dr = Math.min(...cellen.map((x) => x.r)), dc = Math.min(...cellen.map((x) => x.c));
  if (dr & 1) dr -= 1;
  for (const x of cellen) { x.r -= dr; x.c -= dc; }
  // de kaart schuift mee, zodat de bijen op het scherm blijven staan
  const { pw, ph } = maat(); zicht.x += dc * pw * zicht.z; zicht.y += dr * ph * zicht.z;
}
function wijzig() {
  normaliseer();
  for (const x of [...cellen].sort(leesvolgorde)) if (x.auto) x.bron = [buurBron(x)];
  for (const x of cellen) { x.bron = x.bron.filter((b) => b === "in" || cellen.includes(b)); if (!x.bron.length) x.bron = [buurBron(x)]; }
  ordenen(); uitkomsten = []; eindpakket = null; tekenKetting(); bewaarHash();
}
function volgendVak() {
  if (!cellen.length) return { r: 0, c: 0 };
  const basis = laatst && cellen.includes(laatst) ? laatst : [...cellen].sort(leesvolgorde).pop();
  let c = basis.c + 1; while (bijOp(basis.r, c)) c++;
  return { r: basis.r, c };
}
function zet(id, r, c) {
  if (bijOp(r, c)) { const p = volgendVak(); r = p.r; c = p.c; }
  const cel = { id, r, c, bron: [], auto: true }; cellen.push(cel); laatst = cel; doelVak = null; koppel = null; wijzig();
}
/** Een bij een vakje opschuiven; staat daar al een bij, dan ruilen ze van plek. */
function verschuif(cel, dr, dc) {
  let r = cel.r + dr, c = cel.c + dc;
  verplaatsNaar(cel, r, c);
}
function verplaatsNaar(cel, r, c) {
  const ander = bijOp(r, c);
  if (ander === cel) return;
  if (ander) { ander.r = cel.r; ander.c = cel.c; }
  cel.r = r; cel.c = c; laatst = cel; wijzig();
}
function verwijder(cel) {
  // Wie zelf gekozen honing uit deze bij haalde, krijgt nu de bron van deze bij.
  for (const x of cellen) if (!x.auto && x.bron.includes(cel)) x.bron = [...new Set(x.bron.flatMap((b) => (b === cel ? cel.bron : [b])))];
  cellen = cellen.filter((x) => x !== cel); if (koppel === cel) koppel = null; if (actief === cel) actief = null; wijzig();
}
function voegBronToe(b) {
  const cel = koppel; if (!cel) return;
  if (b === cel || (b !== "in" && hangtAf(b, cel))) { setStatus(tl("Dat kan niet: dan stroomt de honing in een kring.", "That is not possible: the honey would flow in a circle.")); return tekenKetting(); }
  // Al een bron? Dan gaat hij eraf (als er nog een overblijft). Anders komt hij erbij: de honing wordt samengevoegd.
  if (cel.bron.includes(b)) { if (cel.bron.length > 1) cel.bron = cel.bron.filter((x) => x !== b); }
  else cel.bron = b === "in" ? ["in", ...cel.bron] : [...cel.bron, b];
  cel.auto = false; wijzig();
}
function terugNaarBuren(cel) { cel.auto = true; wijzig(); }

// --- Stappen voor het draaien en het verslag ----------------------------------------------
const alleIds = () => cellen.map((x) => x.id);
const refVan = (b) => (b === "in" ? "in" : `c${cellen.indexOf(b)}`);
function stappen() { return cellen.map((x, i) => ({ id: x.id, ref: `c${i}`, van: x.bron.map(refVan), zijcel: true, j: i })); }
const stapIndex = (r) => (r === "in" ? -1 : Number(r.slice(1)));
const refNaam = (r) => (r === "in" ? t("raat.invoer", "invoer") : `⬡${Number(r.slice(1)) + 1} ${byId[cellen[Number(r.slice(1))]?.id]?.naam ?? "?"}`);
/** De bijen waar geen andere bij meer honing uit haalt: daar zit het resultaat. */
const bladeren = () => cellen.map((x, i) => i).filter((i) => !cellen.some((y) => y.bron.includes(cellen[i])));
function soort(file) {
  const n = file.name.toLowerCase(), t = file.type || "";
  if (t.startsWith("audio/") || t.startsWith("video/") || /\.(wav|mp3|m4a|aac|ogg|opus|flac|mp4|mov|webm|3gp)$/.test(n)) return "audio";
  if (t.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(n)) return "beeld";
  return "tekst";
}
const startSoorten = () => new Set(invoer.tekst.trim() ? ["tekst"] : invoer.file ? [soort(invoer.file)] : []);
/** Wat elke bij binnenkrijgt, voor de kleur (past of past niet). */
function analyseRaat(start) {
  const beschikbaar = new Map([["in", new Set(start)]]), past = [];
  for (const st of stappen()) {
    const b = new Set(); for (const r of st.van) for (const x of beschikbaar.get(r) ?? []) b.add(x);
    const m = byId[st.id]; past.push(m.in.every((x) => b.has(x))); for (const x of m.out) b.add(x); beschikbaar.set(st.ref, b);
  }
  return { past, beschikbaar };
}

// --- Bewaren en delen: de korf als tekst ----------------------------------------------------
// In een link: per bij id.rij.kolom.bronnen, gescheiden door komma's; bronnen als in of cN (N = plek in de lijst),
// met + ertussen; daarna eventueel h ("zelf gekozen bron", anders volgt de bij zijn buren) en o… (eigen instellingen).
const korfData = () => cellen.map((x) => ({ id: x.id, r: x.r, c: x.c, van: x.bron.map(refVan), auto: x.auto, ...(x.opties ? { opties: x.opties } : {}) }));
function uitData(lijst) {
  const uit = (lijst ?? []).filter((x) => byId[x?.id]).map((x) => ({ id: byId[x.id].id, r: Number(x.r) || 0, c: Number(x.c) || 0, van: x.van ?? ["in"], auto: x.auto !== false, bron: [], opties: schoneOpties(byId[x.id].opties, x.opties) }));
  uit.forEach((x, i) => { x.bron = x.van.map((v) => (v === "in" ? "in" : uit[Number(String(v).slice(1))])).filter((b, k, a) => b && (b === "in" || uit.indexOf(b) < i) && a.indexOf(b) === k); if (!x.bron.length) x.bron = ["in"]; delete x.van; });
  // twee bijen op één plek (een met de hand gemaakte link): de tweede schuift op
  for (const x of uit) while (uit.some((y) => y !== x && y.r === x.r && y.c === x.c && uit.indexOf(y) < uit.indexOf(x))) x.c++;
  return uit;
}
const korfHash = () => hashVanData(korfData());
function leesKorfHash(tekst) {
  return uitData(dataVanHash(tekst));
}
/** Oude links en sessies (ketting en zijcellen) als korf: de ketting op de bovenste rij, elke zijcel onder zijn bron. */
function uitKetting(ket = [], zij = []) {
  const uit = ket.map((id, i) => ({ id, r: 0, c: i, van: [i ? `c${i - 1}` : "in"], auto: true }));
  for (const z of zij) {
    const van = (z.van ?? ["in"]).map((r) => (r === "in" ? "in" : r[0] === "h" ? `c${Number(r.slice(1))}` : `c${ket.length + Number(r.slice(1))}`));
    const eerste = uit[Number((van.find((v) => v !== "in") ?? "c-1").slice(1))];
    const c = eerste ? eerste.c : 0; let r = eerste ? eerste.r + 1 : 1; while (uit.some((x) => x.r === r && x.c === c)) r++;
    uit.push({ id: z.id, r, c, van, auto: false });
  }
  return uitData(uit);
}
/** Zijcellen uit een oude link: id@bron+bron;... met hN (kraal N) en zN (zijcel N). */
function leesOudeZij(tekst) {
  return (tekst ?? "").split(";").filter(Boolean).map((d) => { const [id, van] = d.split("@"); return { id, van: (van ?? "in").split(/[+ ]/).filter((r) => /^(in|[hz]\d+)$/.test(r)) }; }).filter((z) => byId[z.id]);
}
/** Korf uit een bewaarde sessie of tussenstand: nieuw (korf) of oud (ketting en zijcellen). */
const korfUit = (s) => (s.korf ? uitData(s.korf) : uitKetting((s.ketting ?? []).filter((k) => byId[k]), (s.zij ?? []).filter((z) => byId[z.id])));

// --- De korf als kaart: schuiven en zoomen -------------------------------------------------
const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
/** Afstand tussen vakjes in px bij zoom 1: dezelfde maten als in style.css (.vak en de tussenruimte). */
const maat = () => ({ pw: 8.7 * rem(), ph: 8.6 * rem() });
// Eén stroomlaag voor de hele sessie; tekenKetting hangt hem telkens in het nieuwe venster.
const stroom = stroomlaag({ zicht: () => zicht, maat, rem });
let geschoven = false;
let pasAan = true;       // na laden: de hele korf in beeld zetten   // net geschoven: de klik die daarop volgt telt niet
function zichtbaar() {
  const v = document.querySelector("#ketting .korfkaart") ?? $("ketting"), b = Math.max(v.clientWidth, 320), h = Math.max(v.clientHeight, 300);
  const { pw, ph } = maat(), z = zicht.z;
  const r0 = Math.floor(-zicht.y / (ph * z)) - 1, r1 = Math.ceil((h - zicht.y) / (ph * z)) + 1;
  const c0 = Math.floor(-zicht.x / (pw * z)) - 1, c1 = Math.ceil((b - zicht.x) / (pw * z)) + 1;
  return { r0, r1: Math.min(r1, r0 + 40), c0, c1: Math.min(c1, c0 + 40) };
}
function plaatsKaart(raster = document.querySelector("#ketting .korf")) {
  if (!raster || gebruik) return;
  const { pw, ph } = maat();
  raster.style.transform = `translate(${zicht.x + Number(raster.dataset.c0) * pw * zicht.z}px, ${zicht.y + Number(raster.dataset.r0) * ph * zicht.z}px) scale(${zicht.z})`;
}
/** Valt het getekende rooster buiten beeld, dan opnieuw tekenen met de vakjes die nu in beeld zijn. */
function bijwerkenKaart() {
  const raster = document.querySelector("#ketting .korf"); if (!raster) return;
  const nu = zichtbaar(), r0 = Number(raster.dataset.r0), c0 = Number(raster.dataset.c0), rijen = raster.children.length, kol = raster.firstChild?.children.length ?? 0;
  if (nu.r0 < r0 || nu.c0 < c0 || nu.r1 > r0 + rijen - 1 || nu.c1 > c0 + kol - 1 || rijen - (nu.r1 - nu.r0 + 1) > 6 || kol - (nu.c1 - nu.c0 + 1) > 6) tekenKetting();
  else plaatsKaart(raster);
}
function zoom(factor, mx, my) {
  const v = document.querySelector("#ketting .korfkaart"); if (!v) return;
  mx ??= v.clientWidth / 2; my ??= v.clientHeight / 2;
  const z = Math.min(1.6, Math.max(0.3, zicht.z * factor)), f = z / zicht.z;
  zicht.x = mx - (mx - zicht.x) * f; zicht.y = my - (my - zicht.y) * f; zicht.z = z; bijwerkenKaart();
}
/** Alle bijen in beeld, links boven beginnend; nooit groter dan ware grootte. */
function passend() {
  const v = document.querySelector("#ketting .korfkaart"), { pw, ph } = maat();
  const b = v?.clientWidth || $("ketting").clientWidth - 16 || 800, h = v?.clientHeight || 26 * rem();
  if (!cellen.length) { zicht = { x: 24, y: 16, z: 1 }; return; }
  const r0 = Math.min(...cellen.map((x) => x.r)), r1 = Math.max(...cellen.map((x) => x.r)), c0 = Math.min(...cellen.map((x) => x.c)), c1 = Math.max(...cellen.map((x) => x.c));
  const breed = (c1 - c0 + 1.5) * pw, hoog = (r1 - r0 + 1) * ph;
  const z = Math.max(0.3, Math.min(1, (b - 48) / breed, (h - 32) / hoog));
  zicht = { z, x: Math.max(24, (b - breed * z) / 2) - c0 * pw * z, y: Math.max(16, (h - hoog * z) / 2) - r0 * ph * z };
}
function kaartKnoppen() {
  const k = document.createElement("div"); k.className = "kaartknoppen";
  k.innerHTML = `<button data-z="uit" title="${tl("Uitzoomen", "Zoom out")}">−</button><button data-z="in" title="${tl("Inzoomen", "Zoom in")}">＋</button><button data-z="passend" title="${tl("Alle bijen in beeld", "Show all bees")}">⌂</button>`;
  k.onclick = (e) => { const z = e.target.closest("button")?.dataset.z; if (z === "uit") zoom(1 / 1.25); if (z === "in") zoom(1.25); if (z === "passend") { passend(); tekenKetting(); } };
  return k;
}
// Schuiven met muis of vinger op de korf (niet op een bij), knijpen of het wieltje om te zoomen.
{
  const box = $("ketting"), vingers = new Map(); let start = null, knijp = null;
  box.addEventListener("pointerdown", (e) => {
    if (gebruik || !e.target.closest(".korfkaart") || e.target.closest(".vak.cel, .kaartknoppen") || e.button > 0) return;
    vingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (vingers.size === 1) { start = { x: e.clientX, y: e.clientY, kx: zicht.x, ky: zicht.y }; geschoven = false; }
    if (vingers.size === 2) { const [a, b] = [...vingers.values()]; knijp = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zicht.z }; }
  });
  window.addEventListener("pointermove", (e) => {
    if (!vingers.has(e.pointerId)) return;
    vingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = box.querySelector(".korfkaart"); if (!v) return;
    if (vingers.size === 2 && knijp) {
      const [a, b] = [...vingers.values()], o = v.getBoundingClientRect();
      zoom((knijp.z * Math.hypot(a.x - b.x, a.y - b.y) / knijp.d) / zicht.z, (a.x + b.x) / 2 - o.left, (a.y + b.y) / 2 - o.top); geschoven = true; return;
    }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!geschoven && Math.hypot(dx, dy) < 6) return;
    geschoven = true; v.classList.add("schuift"); zicht.x = start.kx + dx; zicht.y = start.ky + dy; plaatsKaart();
  });
  const los = (e) => {
    if (!vingers.delete(e.pointerId)) return;
    if (vingers.size < 2) knijp = null;
    if (!vingers.size) { start = null; box.querySelector(".korfkaart")?.classList.remove("schuift"); if (geschoven) { bijwerkenKaart(); setTimeout(() => (geschoven = false), 0); } }
  };
  window.addEventListener("pointerup", los); window.addEventListener("pointercancel", los);
  box.addEventListener("wheel", (e) => {
    const v = e.target.closest(".korfkaart"); if (!v || gebruik) return;
    e.preventDefault(); const o = v.getBoundingClientRect();
    if (e.ctrlKey || !e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - o.left, e.clientY - o.top);
    else { zicht.x -= e.deltaX || e.deltaY; bijwerkenKaart(); }
  }, { passive: false });
  window.addEventListener("resize", () => !gebruik && bijwerkenKaart());
}

// --- Instellingen en context per bij ---------------------------------------------------------
/** Tekent het paneel onder de korf voor de bij waarvan ⚙ is aangetikt. Niet bij elke wijziging: dan raakt het veld zijn cursor kwijt. */
function tekenOpties() {
  const box = $("bij-opties"); box.replaceChildren(); box.hidden = !instel || gebruik;
  if (box.hidden) return;
  const cel = instel, m = byId[cel.id];
  box.style.setProperty("--c", kleur[m.groep]);
  box.append(optiePaneel({
    titel: `${ICOON[m.groep]} ⬡${cellen.indexOf(cel) + 1} ${m.naam}`, schema: m.opties, waarden: cel.opties, extern: !!m.extern,
    wijzig: (ruw) => {
      cel.opties = schoneOpties(m.opties, ruw); bewaarHash(); $("proef").href = link(true); toonVraagEnStem();
      document.querySelector(`#ketting .vak.cel[data-i="${cellen.indexOf(cel)}"]`)?.classList.toggle("ingesteld", !!cel.opties);
      return cel.opties;
    },
    sluit: () => { instel = null; tekenKetting(); },
    opnieuw: () => { const i = cellen.indexOf(cel); if (!bezig && uitkomsten[i] && uitkomsten.slice(0, i).every((u) => u?.ok)) draai(i); else setStatus(tl("Laat eerst de korf een keer werken; daarna kan deze bij apart opnieuw.", "Let the hive run once first; after that this bee can go again on its own.")); },
  }));
}
/** Het vraagveld en de stemkeuze bij de invoer zijn alleen nodig voor bijen die daar geen eigen waarde voor hebben. */
function toonVraagEnStem() {
  $("vraag").style.display = cellen.some((x) => byId[x.id].vraag && !x.opties?.vraag) ? "" : "none";
  $("stem-rij").style.display = cellen.some((x) => byId[x.id].stem && !x.opties?.stem) ? "" : "none";
}

// --- De korf tekenen ------------------------------------------------------------------------
let getekendVoor = null;
function tekenKetting() {
  if (instel && !cellen.includes(instel)) instel = null;
  if (getekendVoor !== instel || (instel && $("bij-opties").dataset.i !== String(cellen.indexOf(instel)))) { getekendVoor = instel; $("bij-opties").dataset.i = cellen.indexOf(instel); tekenOpties(); }
  if (pasAan && !gebruik) { pasAan = false; passend(); }
  const box = $("ketting"); box.replaceChildren();
  const start = startSoorten(), { past } = analyseRaat(start);
  // de invoer: waar de eerste honing vandaan komt
  const s = document.createElement("div"); s.className = "startkraal" + (start.size ? " on" : "") + (koppel ? " kiesbaar" : "") + (koppel?.bron.includes("in") ? " isbron" : "");
  s.innerHTML = `<span class="bol">${start.has("audio") ? "🎙️" : start.has("beeld") ? "📷" : start.size ? "📄" : "＋"}</span><span class="naam">${start.size ? [...start].map((x) => SLEUTELS[x]).join(", ") : tl("invoer", "input")}</span>`;
  s.onclick = () => { if (koppel) voegBronToe("in"); };
  box.append(s);
  const hint = document.createElement("p"); hint.className = "raat-hint small";
  hint.textContent = koppel ? tl(`Tik op de invoer of een bij om die als bron van ⬡${cellen.indexOf(koppel) + 1} toe te voegen; tik op een bron om hem weg te halen. Tik nog eens op ＋ als je klaar bent.`, `Tap the input or a bee to add it as a source for ⬡${cellen.indexOf(koppel) + 1}; tap a source to take it away. Tap ＋ again when you are done.`)
    : doelVak ? tl("Kies een bij uit de zwerm voor het gekozen vakje.", "Pick a bee from the swarm for the chosen cell.")
    : cellen.length ? tl("Een bij haalt honing uit zijn buur links, anders erboven. Tik op een bij voor de pijltjes en knoppen. Sleep de korf om te schuiven, zoom met het wieltje, knijpen of − ＋.", "A bee takes honey from its neighbour on the left, otherwise from above. Tap a bee for its arrows and buttons. Drag the hive to move around, zoom with the wheel, a pinch or − ＋.") : "";
  if (!gebruik && hint.textContent) box.append(hint);
  // Het rooster is een kaart: getekend wordt wat in beeld is, plus een rand. Uitzoomen of schuiven laat
  // dus vanzelf lege rijen en kolommen boven, onder en naast de bijen zien.
  const venster = document.createElement("div"); venster.className = "korfkaart"; box.append(venster);
  if (!gebruik) venster.append(stroom);
  const raster = document.createElement("div"); raster.className = "korf"; venster.append(raster);
  const { r0, r1, c0, c1 } = gebruik ? { r0: Math.min(0, ...cellen.map((x) => x.r)), r1: Math.max(0, ...cellen.map((x) => x.r)), c0: Math.min(0, ...cellen.map((x) => x.c)), c1: Math.max(0, ...cellen.map((x) => x.c)) } : zichtbaar();
  if (!gebruik) { raster.dataset.r0 = r0; raster.dataset.c0 = c0; plaatsKaart(raster); venster.append(kaartKnoppen()); }
  for (let r = r0; r <= r1; r++) {
    const rij = document.createElement("div"); rij.className = "korfrij" + (r & 1 ? " oneven" : ""); raster.append(rij);
    for (let c = c0; c <= c1; c++) {
      const cel = bijOp(r, c), vak = document.createElement("div"); vak.dataset.r = r; vak.dataset.c = c;
      if (!cel) {
        vak.className = "vak leeg" + (doelVak?.r === r && doelVak?.c === c ? " doel" : "");
        if (gebruik) vak.style.visibility = "hidden";
        vak.innerHTML = `<span class="hex"><span>＋</span></span>`; vak.title = tl("Leeg vakje: sleep hier een bij heen, of tik en kies een bij uit de zwerm", "Empty cell: drag a bee here, or tap and pick a bee from the swarm");
        vak.onclick = () => { if (geschoven) return; doelVak = doelVak?.r === r && doelVak?.c === c ? null : { r, c }; koppel = actief = null; tekenKetting(); };
        rij.append(vak); continue;
      }
      const i = cellen.indexOf(cel), m = byId[cel.id], u = uitkomsten[i];
      vak.className = "vak cel" + (m.komt ? " komt" : "") + (u ? (u.ok ? " klaar" : " mislukt") : "") + (past[i] ? "" : " past-niet") + (koppel === cel ? " koppel" : "") + (koppel && koppel !== cel ? " kiesbaar" : "") + (koppel?.bron.includes(cel) ? " isbron" : "") + (gekozenKraal === i ? " gekozen" : "") + (actief === cel || koppel === cel ? " actief" : "") + (cel.opties ? " ingesteld" : "") + (instel === cel ? " instellen" : "");
      vak.style.setProperty("--c", kleur[m.groep]); vak.dataset.i = i; vak.draggable = !gebruik;
      vak.innerHTML = `<span class="hex"><span>${ICOON[m.groep]}</span></span><span class="naam">⬡${i + 1} ${m.naam}</span><span class="van"></span><span class="sub"></span>
        <span class="knoppen"><button data-k="l">‹</button><button data-k="o">˄</button><button data-k="n">˅</button><button data-k="r">›</button><button data-k="b">＋</button>${m.opties ? `<button data-k="s">⚙</button>` : ""}${cel.auto ? "" : `<button data-k="a">↺</button>`}<button data-k="x">✕</button></span>`;
      { const v = vak.querySelector(".van"); v.textContent = `${t("raat.uit", "uit")}: ${cel.bron.map((b) => refNaam(refVan(b))).join(" + ")}`; v.title = v.textContent; }
      vak.querySelector(".sub").textContent = u ? u.samenvatting : gebruik ? "" : m.komt ? tl("bestaat nog niet", "does not exist yet") : past[i] ? m.out.map((x) => SLEUTELS[x]).join(", ") || t("raat.oordeel", "oordeel") : `${t("raat.mist", "mist")} ${m.in.map((x) => SLEUTELS[x]).join("+")}`;
      const titels = { l: tl("naar links", "move left"), o: tl("omhoog", "move up"), n: tl("omlaag", "move down"), r: tl("naar rechts", "move right"), b: t("raat.bronTitel", "Bronnen kiezen: honing samenvoegen of een bron weghalen"), s: tl("Instellingen en context van deze bij", "Settings and context for this bee"), a: tl("Bron weer van de buren", "Source from the neighbours again"), x: tl("weg", "remove") };
      for (const b of vak.querySelectorAll("button")) b.title = titels[b.dataset.k];
      vak.ondragstart = (e) => { e.dataTransfer.setData("text/plain", "move:" + i); e.dataTransfer.effectAllowed = "move"; };
      vak.onclick = (e) => {
        const k = e.target.closest("button")?.dataset.k;
        if (k === "x") return verwijder(cel);
        if (k === "l") return verschuif(cel, 0, -1);
        if (k === "r") return verschuif(cel, 0, 1);
        if (k === "o") return verschuif(cel, -1, 0);
        if (k === "n") return verschuif(cel, 1, 0);
        if (k === "a") return terugNaarBuren(cel);
        if (k === "s") { instel = instel === cel ? null : cel; koppel = null; tekenKetting(); if (instel) $("bij-opties").scrollIntoView({ block: "nearest", behavior: "smooth" }); return; }
        if (k === "b") { koppel = koppel === cel ? null : cel; doelVak = null; return tekenKetting(); }
        if (koppel && koppel !== cel) return voegBronToe(cel);
        if (geschoven) return;
        // Tik op een bij: zijn pijltjes en knoppen verschijnen (en zijn uitkomst, als die er is). Nog eens tikken: weg.
        actief = actief === cel ? null : cel; koppel = null; tekenKetting(); if (actief) toonUitkomst(i);
      };
      rij.append(vak);
    }
  }
  toonVraagEnStem();
  $("test-rij").style.display = alleIds().some((id) => byId[id].test) ? "" : "none";
  // Taalmodel en geheugen alleen tonen als de korf ze gebruikt: een bij die schrijft, of meer dan één bij met een model.
  $("llm-rij").style.display = alleIds().some((id) => byId[id].llm) ? "" : "none";
  $("llm-info").hidden = !!navigator.gpu || !alleIds().some((id) => byId[id].llm || byId[id].test);
  $("zuinig-rij").style.display = alleIds().filter((id) => !LICHT.has(id) && !byId[id].komt).length > 1 ? "" : "none";
  $("labels-rij").style.display = alleIds().some((id) => byId[id].labels) ? "" : "none";
  $("knip-rij").style.display = alleIds().some((id) => byId[id].knip) ? "" : "none";
  $("apple-noot").style.display = geheugen.apple && alleIds().filter((id) => !LICHT.has(id) && !byId[id].komt).length > 1 ? "" : "none";
  // gebruikersscherm: alleen de invoer tonen die deze korf nodig heeft
  const nodig = gebruik ? invoerNodig() : null;
  $("rec").style.display = $("opname-rij").style.display = !nodig || nodig === "audio" ? "" : "none"; $("cam").style.display = !nodig || nodig === "beeld" ? "" : "none"; $("tekst").style.display = !nodig || nodig === "tekst" ? "" : "none";
  $("proef").href = link(true);
  $("claude-paneel").style.display = alleIds().some((id) => byId[id].extern) ? "" : "none";
  $("claude-api-rij").style.display = $("claude-info").style.display = metSleutel() ? "" : "none"; claudeInfo();
  $("go").disabled = !cellen.length || !start.size || bezig;
  $("leeg").style.display = cellen.length ? "none" : "";
  $("aantal").textContent = cellen.length ? `${cellen.length} ${cellen.length === 1 ? tl("bij", "bee") : tl("bijen", "bees")}` : "";
}
const invoerNodig = () => cellen.filter((x) => x.bron.includes("in")).flatMap((x) => byId[x.id].in).find((x) => ["audio", "beeld", "tekst"].includes(x));

// Slepen in de korf: een bij uit de zwerm op een vakje zetten, of een bij naar een ander vakje verhuizen.
const lane = $("ketting");
lane.addEventListener("dragover", (e) => { if (e.target.closest(".vak")) { e.preventDefault(); lane.querySelectorAll(".vak.over").forEach((v) => v.classList.remove("over")); e.target.closest(".vak").classList.add("over"); } });
lane.addEventListener("dragleave", (e) => e.target.closest?.(".vak")?.classList.remove("over"));
lane.addEventListener("drop", (e) => {
  const vak = e.target.closest(".vak"); if (!vak) return;
  e.preventDefault(); vak.classList.remove("over");
  const d = e.dataTransfer.getData("text/plain"); if (!d) return;
  const r = Number(vak.dataset.r), c = Number(vak.dataset.c), [soortD, waarde] = d.split(":");
  if (soortD === "add") zet(waarde, r, c);
  else if (soortD === "move" && cellen[Number(waarde)]) verplaatsNaar(cellen[Number(waarde)], r, c);
});

// --- Verhalen (recepten) --------------------------------------------------------------
function tekenVerhalen() {
  const v = $("verhalen"); v.replaceChildren();
  for (const r of RECEPTEN) {
    const b = document.createElement("button"); b.className = "verhaal"; b.textContent = r.naam; b.title = r.kralen.map((k) => byId[k].naam).join(" → ");
    b.onclick = () => { pasAan = true; actief = null; cellen = r.korf ? leesKorfHash(r.korf) : uitKetting(r.kralen); koppel = doelVak = null; laatst = cellen[cellen.length - 1] ?? null; uitkomsten = []; eindpakket = null; tekenKetting(); bewaarHash(r.id); $("invoer-hint").textContent = tl(`Dit verhaal begint met ${SLEUTELS[r.invoer]}.`, `This story starts with ${SLEUTELS[r.invoer]}.`); };
    v.append(b);
  }
}
const receptVan = () => (cellen.every((x, i) => x.r === 0 && x.c === i && x.auto) ? RECEPTEN.find((r) => r.kralen.join() === alleIds().join()) : null);
function bewaarHash(recept) { history.replaceState(null, "", `#korf=${korfHash()}${recept ? `&r=${recept}` : ""}`); }
/** Het gebruikersscherm: dezelfde korf, zonder studio. Alleen invoer, start en resultaat, onder elkaar. */
let gebruik = false;
const link = (u) => `${location.origin}${location.pathname}#korf=${korfHash()}${u ? "&u=1" : ""}`;
function zetModus() {
  gebruik = new URLSearchParams(location.hash.slice(1)).has("u");
  document.body.classList.toggle("gebruik", gebruik);
  $("stappen").open = !gebruik; $("go").textContent = gebruik ? "Start" : tl("Aan het werk", "Get to work");
  if (!gebruik) return;
  const extern = metSleutel(), viaApp = alleIds().includes("claude-app"), titel = new URLSearchParams(location.hash.slice(1)).get("n")?.slice(0, 80) || (receptVan()?.naam ?? tl("Korf", "Hive"));
  $("gebruik-titel").textContent = titel; document.title = titel;
  $("gebruik-uitleg").textContent = extern ? tl("Alles gebeurt op dit toestel, op één stap na: Verslag door Claude stuurt de tekst naar Anthropic. Je ziet eerst wat er verstuurd wordt.", "Everything happens on this device, except one step: Report by Claude sends the text to Anthropic. You see first what will be sent.") : viaApp ? tl("Alles gebeurt op dit toestel. Voor het verslag breng je de tekst zelf naar de Claude-app; je ziet hem eerst.", "Everything happens on this device. For the report you take the text to the Claude app yourself; you see it first.") : tl("Alles gebeurt op dit toestel. Je opname, foto of tekst gaat niet naar een server.", "Everything happens on this device. Your recording, photo or text does not go to a server.");
  $("naar-studio").href = link(false);
  const nodig = invoerNodig();
  setStatus({ audio: tl("Neem op of kies een geluidsbestand, en tik dan op Start.", "Record or choose an audio file, then tap Start."), beeld: tl("Maak een foto of kies een afbeelding, en tik dan op Start.", "Take a photo or choose an image, then tap Start."), tekst: tl("Typ of plak je tekst, of kies een bestand, en tik dan op Start.", "Type or paste your text, or choose a file, then tap Start.") }[nodig] ?? tl("Kies de invoer en tik op Start.", "Choose the input and tap Start."));
}
function laadHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const r = RECEPTEN.find((x) => x.id === h.get("r"));
  // korf= is de korf; k= en z= zijn links uit de tijd van de ketting (hoofdtak en zijcellen)
  pasAan = true; actief = null; cellen = h.get("korf") ? leesKorfHash(h.get("korf")) : h.get("k") ? uitKetting(h.get("k").split(",").filter((id) => byId[id]), leesOudeZij(h.get("z"))) : r ? (r.korf ? leesKorfHash(r.korf) : uitKetting(r.kralen)) : [];
  koppel = doelVak = null; laatst = cellen[cellen.length - 1] ?? null;
  if (r) $("invoer-hint").textContent = tl(`Dit verhaal begint met ${SLEUTELS[r.invoer]}.`, `This story starts with ${SLEUTELS[r.invoer]}.`);
}

// --- Invoer ----------------------------------------------------------------------------
function zetBestand(f, label) {
  invoer.file = f; invoer.tekst = ""; $("tekst").value = "";
  $("invoer-info").textContent = `${label} · ${grootte(f.size)} · ${SLEUTELS[soort(f)]}`;
  const a = $("preview-audio"), img = $("preview-beeld"); a.style.display = img.style.display = "none";
  if (soort(f) === "audio") { a.src = URL.createObjectURL(f); a.style.display = ""; }
  if (soort(f) === "beeld") { img.src = URL.createObjectURL(f); img.style.display = ""; }
  uitkomsten = []; tekenKetting();
}
$("vraag").oninput = () => { invoer.vraag = $("vraag").value; };

// --- Verslag door Claude: instellingen (alles in localStorage op dit toestel) en de controle vóór versturen
for (const [id, m] of Object.entries(CLAUDE_MODELLEN)) $("claude-model").add(new Option(m.naam, id));
/** Alleen de bij die zelf naar de API gaat heeft een sleutel nodig. */
function metSleutel() { return alleIds().includes("claude"); }
function claudeInfo() { const m = CLAUDE_MODELLEN[claudeInstelling.model]; $("claude-info").textContent = tl(`${m.naam}: $${m.in} per miljoen tokens invoer, $${m.uit} uitvoer; ${m.bewaring} door Anthropic. ${claudeInstelling.sleutel ? "Sleutel staat op dit toestel." : "Nog geen sleutel ingevoerd."}`, `${m.naam}: $${m.in} per million input tokens, $${m.uit} output; ${m.bewaring} by Anthropic. ${claudeInstelling.sleutel ? "The key is on this device." : "No key entered yet."}`);
  $("claude-kort").textContent = !metSleutel() ? tl("context, namenlijst en sjabloon", "context, name list and template") : claudeInstelling.sleutel ? tl(`${m.naam} · sleutel ingesteld · ${claudeInstelling.context.trim() ? "met projectcontext" : "zonder projectcontext"} · tik om te wijzigen`, `${m.naam} · key set · ${claudeInstelling.context.trim() ? "with project context" : "without project context"} · tap to change`) : tl("nog instellen: voer je API-sleutel in", "to set up: enter your API key"); }
$("claude-sleutel").value = claudeInstelling.sleutel; $("claude-model").value = claudeInstelling.model;
$("claude-context").value = claudeInstelling.context; $("claude-sjabloon").value = claudeInstelling.sjabloon; claudeInfo();
$("claude-paneel").open = !claudeInstelling.sleutel;   // eenmaal ingesteld blijft het paneel dicht
$("claude-sleutel").oninput = (e) => { zetClaude("sleutel", e.target.value.trim()); claudeInfo(); };
$("claude-wis").onclick = () => { zetClaude("sleutel", ""); $("claude-sleutel").value = ""; claudeInfo(); };
$("claude-model").onchange = (e) => { zetClaude("model", e.target.value); claudeInfo(); };
$("claude-context").oninput = (e) => { zetClaude("context", e.target.value); claudeInfo(); };
$("claude-woordenlijst").value = claudeInstelling.woordenlijst; $("claude-namenlijst").value = claudeInstelling.namenlijst;
$("claude-woordenlijst").oninput = (e) => zetClaude("woordenlijst", e.target.value);
$("claude-namenlijst").oninput = (e) => zetClaude("namenlijst", e.target.value);
$("claude-sjabloon").oninput = (e) => zetClaude("sjabloon", e.target.value);
$("claude-sjabloon-bestand").onclick = () => $("claude-sjabloon-file").click();
$("claude-sjabloon-file").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const t = await fileToText(f); $("claude-sjabloon").value = t; zetClaude("sjabloon", t); e.target.value = ""; };
$("claude-sjabloon-voorbeeld").onclick = () => { $("claude-sjabloon").value = VOORBEELD_SJABLOON; zetClaude("sjabloon", VOORBEELD_SJABLOON); };
claudeInstelling.bevestig = ({ tekst, model, gemaskeerd, aantalPgg, eigen = [] }) => new Promise((klaar) => {
  const d = $("claude-dialoog"), woorden = tekst.split(/\s+/).filter(Boolean).length;
  $("claude-dialoog-info").innerHTML = tl(`${woorden} woorden naar <b>${model.naam}</b> (${model.bewaring}). `, `${woorden} words to <b>${model.naam}</b> (${model.bewaring}). `) + (gemaskeerd ? tl(`Er zijn ${aantalPgg} persoonsgegevens gemaskeerd; kijk of er nog namen of nummers in staan die niet weg mogen.`, `${aantalPgg} personal data items were masked; check whether any names or numbers remain that must not leave.`) : tl(`<b class="waarschuwing">Let op: deze tekst is niet gemaskeerd.</b> Zet <i>Persoonsgegevens maskeren</i> vóór deze bij als er namen in staan.`, `<b class="waarschuwing">Note: this text is not masked.</b> Put <i>Mask personal data</i> before this bee if it contains names.`)) + (claudeInstelling.context.trim() ? tl(" De projectcontext en het sjabloon gaan ook mee.", " The project context and the template are sent too.") : tl(" Het sjabloon gaat ook mee.", " The template is sent too."));
  // Wat bij deze bij zelf is ingevuld gaat ook weg, en kan uit een link van iemand anders komen: dus laten zien.
  $("claude-dialoog-tekst").textContent = [...eigen.map(([naam, t]) => `[${naam}]\n${t.trim()}`), ...(eigen.length ? [`[${tl("Tekst", "Text")}]`] : []), tekst].join("\n\n").replace(/(\[(?:Tekst|Text)\])\n\n/, "$1\n");
  const sluit = (ja) => { d.close(); $("claude-stuur").onclick = $("claude-stop").onclick = d.oncancel = null; klaar(ja); };
  $("claude-stuur").onclick = () => sluit(true); $("claude-stop").onclick = () => sluit(false); d.oncancel = () => sluit(false);
  d.showModal();
});
/** Verslag via de Claude-app: laten zien wat er weggaat, laten kopiëren, en wachten op het geplakte antwoord (of null). */
claudeInstelling.plak = ({ pakket, pgg }) => new Promise((klaar) => {
  const d = $("plak-dialoog"), veld = $("plak-antwoord"), kopieer = $("plak-kopieer"), kopieerTekst = kopieer.textContent, letOp = $("plak-let-op");
  $("plak-info").innerHTML = pgg ? tl(`Er zijn ${pgg.length} persoonsgegevens gemaskeerd; kijk of er nog namen of nummers in staan die niet weg mogen.`, `${pgg.length} personal data items were masked; check whether any names or numbers remain that must not leave.`) : tl("<b class=\"waarschuwing\">Let op: deze tekst is niet gemaskeerd.</b> Zet <i>Persoonsgegevens maskeren</i> vóór deze bij als er namen in staan.", "<b class=\"waarschuwing\">Note: this text is not masked.</b> Put <i>Mask personal data</i> before this bee if it contains names.");
  $("plak-tekst").textContent = pakket; veld.value = ""; letOp.textContent = ""; $("plak-klaar").disabled = true;
  const sluit = (antwoord) => { d.close(); kopieer.textContent = kopieerTekst; veld.value = ""; $("plak-tekst").textContent = ""; d.oncancel = null; klaar(antwoord); };
  kopieer.onclick = async () => {
    try { await navigator.clipboard.writeText(pakket); kopieer.textContent = tl("Gekopieerd ✓", "Copied ✓"); }
    catch { getSelection().selectAllChildren($("plak-tekst")); letOp.textContent = tl("Kopiëren lukte niet vanzelf. De tekst is geselecteerd: kopieer hem zelf.", "Copying did not work. The text is selected: copy it yourself."); }
  };
  $("plak-deel").hidden = !navigator.share; $("plak-deel").onclick = () => navigator.share({ text: pakket }).catch(() => {});
  veld.oninput = () => {
    const antwoord = veld.value.trim(), eigenOpdracht = antwoord.length > 200 && pakket.startsWith(antwoord.slice(0, 200)), onbekend = zetTerug(antwoord, pgg ?? []).onbekend;
    $("plak-klaar").disabled = !antwoord || eigenOpdracht;
    letOp.textContent = eigenOpdracht ? tl("Dit is de opdracht zelf, niet het antwoord van Claude.", "This is the instruction itself, not Claude's answer.")
      : onbekend.length ? tl(`Codes die niet bij deze tekst horen: ${onbekend.slice(0, 5).join(", ")}. Is dit het antwoord op deze tekst?`, `Codes that do not belong to this text: ${onbekend.slice(0, 5).join(", ")}. Is this the answer to this text?`) : "";
  };
  $("plak-klaar").onclick = () => sluit(veld.value.trim()); $("plak-later").onclick = () => sluit(null);
  d.oncancel = (e) => { if (veld.value.trim()) e.preventDefault(); else sluit(null); };   // een geplakt antwoord gaat niet weg met Escape
  d.showModal();
  // De opdracht staat bovenaan, maar controleren doe je de tekst: begin daar.
  const vak = $("plak-tekst"), knip = pakket.indexOf("<transcript>"), begin = document.createElement("span");
  vak.replaceChildren(pakket.slice(0, knip), begin, pakket.slice(knip)); vak.scrollTop += begin.getBoundingClientRect().top - vak.getBoundingClientRect().top - 8;
});
$("pick").onclick = () => $("file").click();
$("file").onchange = (e) => { const f = e.target.files?.[0]; if (f) zetBestand(f, f.name); e.target.value = ""; };
$("tekst").oninput = () => { invoer.tekst = $("tekst").value; if (invoer.tekst.trim()) { invoer.file = null; $("invoer-info").textContent = tl(`${invoer.tekst.trim().split(/\s+/).length} woorden getypt`, `${invoer.tekst.trim().split(/\s+/).length} words typed`); $("preview-audio").style.display = $("preview-beeld").style.display = "none"; } uitkomsten = []; tekenKetting(); };
let opnameNoot = "";
try { $("opname-soort").value = localStorage.getItem("antbench.opname") === "zaal" ? "zaal" : "dichtbij"; } catch {}
$("opname-soort").onchange = (e) => { try { localStorage.setItem("antbench.opname", e.target.value); } catch {} };
$("rec").onclick = async () => {
  const btn = $("rec");
  if (recorder?.state === "recording") { recorder.stop(); return; }
  try {
    // Dichtbij: de standaard van de browser, afgesteld op bellen (echo- en ruisonderdrukking, automatisch volume).
    // Zaal: die bewerkingen uit, want ze drukken verre stemmen weg en regelen het volume op wie het dichtst bij zit.
    const zaal = $("opname-soort").value === "zaal";
    const stream = await navigator.mediaDevices.getUserMedia({ audio: zaal ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } : true });
    const inst = stream.getAudioTracks()[0]?.getSettings?.() ?? {};
    const nog = ["echoCancellation", "noiseSuppression", "autoGainControl"].filter((k) => inst[k] === true).map((k) => ({ echoCancellation: tl("echo-onderdrukking", "echo cancellation"), noiseSuppression: tl("ruisonderdrukking", "noise suppression"), autoGainControl: tl("automatisch volume", "automatic gain") })[k]);
    opnameNoot = !zaal ? tl("dichtbij", "close up") : nog.length ? tl(`zaal, maar dit toestel houdt ${nog.join(" en ")} aan`, `room, but this device keeps ${nog.join(" and ")} on`) : tl("zaal, zonder bewerking", "room, unprocessed");
    chunks = []; recorder = zaal ? new MediaRecorder(stream, { audioBitsPerSecond: 128000 }) : new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => { stream.getTracks().forEach((t) => t.stop()); btn.textContent = tl("● Opnemen", "● Record"); btn.classList.remove("rec"); const b = new Blob(chunks, { type: recorder.mimeType }); zetBestand(new File([b], `opname-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.webm`, { type: b.type }), tl(`opname (${opnameNoot})`, `recording (${opnameNoot})`)); };
    recorder.start(); btn.textContent = "■ Stop"; btn.classList.add("rec"); setStatus(tl(`Opnemen (${opnameNoot})…`, `Recording (${opnameNoot})…`));
  } catch (e) { setStatus(tl(`Microfoon niet beschikbaar: ${e.message}`, `Microphone not available: ${e.message}`)); }
};
$("cam").onclick = () => $("camfile").click();
$("camfile").onchange = (e) => { const f = e.target.files?.[0]; if (f) zetBestand(f, tl("foto", "photo")); e.target.value = ""; };
window.addEventListener("dragover", (e) => { if (!lane.contains(e.target)) e.preventDefault(); });
window.addEventListener("drop", (e) => { if (lane.contains(e.target)) return; e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) zetBestand(f, f.name); });

// --- Draaien ---------------------------------------------------------------------------
const telWoorden = (t) => (t ?? "").split(/\s+/).filter(Boolean).length;
function samenvatting(m, d, pakket) {
  if (d.passages) return tl(`${d.passages.length} passages gevonden`, `${d.passages.length} passages found`);
  if (d.stopwoorden) return tl(`${d.stopwoorden.length} stopwoordjes`, `${d.stopwoorden.length} filler words`);
  if (d.toon) return d.toon.letOp ? `${tl("let op", "note")}: ${d.toon.soort.join(", ")}` : tl("geen haatdragende taal", "no hate speech");
  if (d.gezichten != null) return d.gezichten ? tl(`${d.gezichten} ${d.gezichten === 1 ? "gezicht" : "gezichten"} vervaagd`, `${d.gezichten} ${d.gezichten === 1 ? "face" : "faces"} blurred`) : tl("geen gezichten gevonden", "no faces found");
  if (d.krant) { const n = d.krant.kolommen, kop = d.krant.delen.some((x) => x.soort === "kop") && n > 1; return tl(`${n} ${n === 1 ? "kolom" : "kolommen"}${kop ? ", met een kop erboven" : ""}`, `${n} ${n === 1 ? "column" : "columns"}${kop ? ", with a heading above" : ""}`); }
  if (d.gliner) return d.gliner;
  if (d.testmodel) return (d.testopdracht ? `${d.testopdracht}: ` : "") + tl(`${telWoorden(d.tekst)} woorden in ${d.testsec.toFixed(0)} s`, `${telWoorden(d.tekst)} words in ${d.testsec.toFixed(0)} s`);
  if (d.viaApp) return tl(`${telWoorden(d.tekst)} woorden · via de Claude-app`, `${telWoorden(d.tekst)} words · via the Claude app`);
  if (d.claude) return tl(`${telWoorden(d.tekst)} woorden · ${d.claude.model}`, `${telWoorden(d.tekst)} words · ${d.claude.model}`);
  if (d.titel) return d.titel;
  if (d.fragmenten != null) return tl(`${d.fragmenten} ${d.fragmenten === 1 ? "fragment" : "fragmenten"}`, `${d.fragmenten} ${d.fragmenten === 1 ? "moment" : "moments"}`);
  if (d.teruggezet != null) return tl(`${d.teruggezet} keer teruggezet`, `${d.teruggezet} put back`) + (d.onbekendeCodes?.length ? tl(` · ${d.onbekendeCodes.length} onbekend`, ` · ${d.onbekendeCodes.length} unknown`) : "");
  if (d.actiepunten != null) return d.actiepunten ? `${d.actiepunten} ${d.actiepunten === 1 ? tl("actiepunt", "action item") : tl("actiepunten", "action items")}` : tl("geen actiepunten gevonden", "no action items found");
  if (d.zekerheid != null) return tl(`${telWoorden(d.tekst)} woorden · ${d.zekerheid} % zeker`, `${telWoorden(d.tekst)} words · ${d.zekerheid} % sure`);
  if (d.overgeslagen) return tl(`overgeslagen: ${d.overgeslagen}`, `skipped: ${d.overgeslagen}`);
  if (d.tekst != null && m.out.includes("tekst")) return tl(`${d.tekst.split(/\s+/).filter(Boolean).length} woorden`, `${d.tekst.split(/\s+/).filter(Boolean).length} words`);
  if (d.geknipt) return d.geknipt.aantal ? tl(`${d.geknipt.aantal} weggeknipt · ${d.geknipt.seconden.toFixed(1)} s korter`, `${d.geknipt.aantal} cut · ${d.geknipt.seconden.toFixed(1)} s shorter`) : tl("geen stopwoordjes gevonden", "no filler words found");
  if (d.spraak) return tl(`${grootte(d.spraak.size)} spraak`, `${grootte(d.spraak.size)} speech`);
  if (d.voorgelezen) return tl(`voorgelezen · ${d.voorgelezen.stem}`, `read aloud · ${d.voorgelezen.stem}`);
  if (d.sprekers) return `${d.sprekerAantal} ${tl("sprekers", "speakers")}`;
  if (d.taal) return `${tl("taal", "language")}: ${d.taal}`;
  if (d.onderwerpen) return d.onderwerpen.slice(0, 2).map((t) => t.name).join(", ");
  if (d.pgg) return tl(`${d.pgg.length} persoonsgegevens`, `${d.pgg.length} personal data items`);
  if (d.tags) return `${d.tags.length} ${tl("trefwoorden", "keywords")}`;
  if (d.nsfw != null) return d.nsfw ? `${tl("niet delen", "do not share")} (${Math.round(d.nsfwScore * 100)} %)` : `ok (${Math.round(d.nsfwScore * 100)} %)`;
  if (d.beoordeling) return tl("beoordeeld", "assessed");
  if (d.audio) return `${fmt(d.audio.duration)} audio`;
  return tl("klaar", "done");
}

$("go").onclick = () => draai(0);
/** iPhone en iPad: de ketting pauzeert en de gebruiker tikt om de volgende stap in een nieuw tabblad te laten lopen. */
function toonVerder(i, m) {
  bezig = false; stopNet(); $("progress").classList.remove("on"); setProgress(0); tekenKetting(); tekenLogboek();
  const a = $("verder");
  a.href = `${location.pathname}${location.search}#korf=${korfHash()}${gebruik ? "&u=1" : ""}`;
  a.textContent = tl(`Ga verder met stap ${i + 1} van ${stappen().length}: ${m.naam} →`, `Continue with step ${i + 1} of ${stappen().length}: ${m.naam} →`);
  $("verder-rij").style.display = ""; $("go").disabled = true;
  setStatus(tl(`Stap ${i} is klaar. Tik op de knop: de volgende stap loopt in een nieuw tabblad, omdat een iPhone anders te weinig geheugen heeft.`, `Step ${i} is done. Tap the button: the next step runs in a new tab, because otherwise an iPhone runs out of memory.`));
  a.scrollIntoView({ block: "center", behavior: "smooth" });
  // Na de tik neemt het nieuwe tabblad het over; dit tabblad laat zijn modellen los door naar een lege melding te gaan.
  a.onclick = () => { spoor("getikt: nieuw tabblad geopend"); setTimeout(() => location.replace(`${BASE}verder.html`), 600); };
}
/** Laat de korf werken. Met vanaf > 0 blijven de eerdere stappen staan en gaat het verder met wat die opleverden. */
async function draai(vanaf = 0, { vervolg = false, reden = "" } = {}) {
  if (bezig) return;
  if (metSleutel() && !claudeInstelling.sleutel) { $("claude-paneel").open = true; $("claude-sleutel").focus(); setStatus(tl("Voer eerst je eigen Anthropic API-sleutel in; hij blijft op dit toestel.", "First enter your own Anthropic API key; it stays on this device.")); return; }
  if (claudeInstelling.sleutel) $("claude-paneel").open = false;
  if (cellen.some((x) => byId[x.id].stem && (x.opties?.stem ?? stemInstelling.stem) === "toestel")) ontgrendelToestelstem();
  if (uitkomsten.slice(0, vanaf).some((u) => !u?.ok)) vanaf = 0;
  const eerder = uitkomsten.slice(0, vanaf);
  bezig = true; uitkomsten = eerder; eindpakket = null; gekozenKraal = null; tekenKetting(); tekenLogboek(); $("go").disabled = true; $("progress").classList.add("on");
  const t0 = performance.now(); performance.clearResourceTimings(); stopNet(); stopNet = volgNetwerk($("net-live"));
  if (vervolg) spoorVervolg(`verder ${reden === "tabblad" ? "in een nieuw tabblad" : "na herladen"}, bij stap ${vanaf + 1}`);
  else await spoorStart(`${VERSION} · korf ${alleIds().join(",")}${vanaf ? ` vanaf stap ${vanaf + 1}` : ""} · zuinig ${geheugen.zuinig ? "aan" : "uit"} · invoer ${invoer.file ? `${soort(invoer.file)} ${grootte(invoer.file.size)} ${invoer.file.type}` : "getypte tekst"}`);
  const alle = stappen();
  // Per stap het pakket ná die stap (snap), zodat zijcellen kunnen aftakken en samenvoegen. Een stap begint met
  // een kopie van zijn bron, of met de samengevoegde pakketten van al zijn bronnen.
  const snap = new Map();
  const naamVan = (r) => (r === "in" ? t("raat.invoer", "invoer") : byId[alle[stapIndex(r)].id].naam);
  const bronVoor = (st) => {
    const [eerste, ...rest] = st.van; const p = { ...snap.get(eerste) };
    if (rest.length) {
      const teksten = st.van.map((r) => [r, snap.get(r)?.tekst]).filter(([, x]) => x != null);
      for (const r of rest) for (const [k, v] of Object.entries(snap.get(r) ?? {})) if (p[k] == null) p[k] = v;
      // Twee takken kunnen elk gemaskeerd hebben: dan horen alle codes bij het pakket, niet alleen die van de eerste.
      const lijsten = st.van.map((r) => snap.get(r)?.pgg).filter(Boolean);
      if (lijsten.length > 1) { p.pgg = voegLijstenSamen(lijsten); p.rollen = st.van.flatMap((r) => snap.get(r)?.rollen ?? []).filter((x, i, a) => a.findIndex((y) => y.placeholder === x.placeholder) === i); }
      if (new Set(teksten.map(([, x]) => x)).size > 1) p.tekst = teksten.map(([r, x]) => `## ${naamVan(r)}\n\n${x}`).join("\n\n");
      p.samengevoegd = st.van.length;
    }
    return p;
  };
  const nodigLater = (k, wat) => alle.slice(k + 1).some((x) => byId[x.id].in.includes(wat));
  let pakket;
  try {
    setStatus(tl("Invoer lezen…", "Reading input…"));
    const zwaar = alle.slice(vanaf).some((st) => byId[st.id].in.some((x) => x === "audio" || x === "beeld"));
    if (!vanaf) pakket = await startpakket(invoer);
    else {
      if (zwaar && !invoer.file) throw new Error(tl("de opname of foto van deze sessie is niet bewaard; begin opnieuw met nieuwe invoer", "the recording or photo of this session was not kept; start again with new input"));
      pakket = invoer.tekst.trim() || (invoer.file && (zwaar || soort(invoer.file) === "tekst")) ? await startpakket(invoer) : {};
      if (invoer.vraag?.trim()) pakket.vraag = invoer.vraag.trim();
    }
    snap.set("in", pakket);
    // Bij verdergaan: de pakketten van de stappen die al klaar zijn opnieuw opbouwen uit wat ze toevoegden.
    for (let k = 0; k < vanaf; k++) {
      const p = bronVoor(alle[k]); Object.assign(p, eerder[k].pakket);
      // Een eerdere kraal kan de foto bewerkt hebben (gezichten vervaagd); ga daarmee verder, niet met het origineel.
      if (eerder[k].pakket.bewerktBeeld && p.beeld) p.beeld = { blob: eerder[k].pakket.bewerktBeeld, pixels: await imageToPixels(eerder[k].pakket.bewerktBeeld) };
      snap.set(alle[k].ref, p);
    }
  }
  catch (e) { setStatus(tl(`Invoer mislukt: ${e.message}`, `Input failed: ${e.message}`)); spoorKlaar(`invoer mislukt: ${e.message}`); bezig = false; stopNet(); tekenKetting(); return; }
  spoor(`invoer gelezen${pakket.audio ? `: ${fmt(pakket.audio.duration)} audio${pakket.audio.sampleRate ? ` op ${pakket.audio.sampleRate} Hz` : ", in stukjes te lezen"}` : ""}${cellen.length ? ` · ${cellen.length} bijen` : ""}`);
  const kaal = (i) => document.querySelector(`.cel[data-i="${i}"]`);
  for (let i = vanaf; i < alle.length; i++) {
    const st = alle[i], m = byId[st.id]; const tb = performance.now();
    // iPhone en iPad: één model per tabblad. Op een iPhone (iOS 26.5) viel de pagina weg bij het laden van elk
    // tweede model, ook van een klein model na een klein model. De pagina herladen hielp niet: de browser houdt
    // hetzelfde proces aan en het geheugen blijft staan (de pagina viel zelfs weg terwijl hij stil stond te
    // wachten). Een nieuw tabblad krijgt wél een eigen proces. Een browser opent alleen na een tik een tabblad,
    // dus bewaren we de tussenstand en tonen we een knop; het nieuwe tabblad gaat verder bij deze stap.
    if (geheugen.zuinig && geheugen.apple && !LICHT.has(m.id) && !m.komt) {
      if (vuil) {
        try {
          await bewaarVervolg({ korf: korfData(), ketting: alleIds(), invoer, uitkomsten, vanaf: i, reden: "tabblad" });
          spoorPauze(`wacht op een tik: verder in een nieuw tabblad bij stap ${i + 1} (${m.id})`);
          toonVerder(i, m); return;
        } catch (e) { spoor(`tussenstand bewaren mislukt: ${e.message ?? e}; verder in dit tabblad`); }
      }
      vuil = true;
    }
    kaal(i)?.classList.add("bezig");
    { const sub = kaal(i)?.querySelector(".sub"); if (sub) sub.textContent = tl("bezig… (zie de regel onderaan)", "working… (see the line at the bottom)"); }
    // Een bij die mislukt, laat de rest doorgaan; alleen de bijen die honing uit haar halen, slaan over.
    const brontekort = st.van.find((r) => r !== "in" && !uitkomsten[stapIndex(r)]?.ok);
    if (brontekort) { uitkomsten[i] = { id: m.id, ok: false, samenvatting: `${t("raat.bronMislukt", "bron niet klaar")}: ${refNaam(brontekort)}`, pakket: {} }; tekenKetting(); tekenLogboek(i); if (!st.zijcel) break; continue; }
    if (m.komt) { uitkomsten[i] = { id: m.id, ok: false, samenvatting: tl("bestaat nog niet", "does not exist yet"), pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(tl(`"${m.naam}" bestaat nog niet; deze bij slaat over.`, `"${m.naam}" does not exist yet; this bee is skipped.`)); if (!st.zijcel) break; continue; }
    const p = bronVoor(st);
    const mist = m.in.filter((x) => p[x] == null);
    if (mist.length) { uitkomsten[i] = { id: m.id, ok: false, samenvatting: `${tl("mist", "missing")} ${mist.map((x) => SLEUTELS[x]).join(", ")}`, pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(tl(`"${m.naam}" mist ${mist.map((x) => SLEUTELS[x]).join(", ")}; ${st.zijcel ? "deze cel blijft leeg" : "dit vakje blijft leeg"}.`, `"${m.naam}" is missing ${mist.map((x) => SLEUTELS[x]).join(", ")}; ${st.zijcel ? "this cell stays empty" : "this cell stays empty"}.`)); if (!st.zijcel) break; continue; }
    try {
      setStatus(`${i + 1}/${alle.length} ${st.zijcel ? `⬡${st.j + 1} ` : ""}${m.naam}…`); setProgress(0); spoor(`stap ${i + 1} ${m.id}${st.zijcel ? ` (zijcel uit ${st.van.join("+")})` : ""}: begin`);
      const kreeg = m.in.map((k) => beschrijf(k, p)).join(" + ") + (p.samengevoegd ? ` · ${t("raat.samengevoegd", "samengevoegd uit")} ${st.van.map(refNaam).join(" + ")}` : ""), tekstVoor = p.tekst;
      // Tijdens het plakken zit de gebruiker in een andere app; een telefoon gooit deze pagina dan soms weg. Bij terugkomst gaat hij hier verder.
      const wacht = m.id === "claude-app";
      if (wacht) await bewaarVervolg({ korf: korfData(), ketting: alleIds(), invoer, uitkomsten: uitkomsten.slice(0, i), vanaf: i, reden: "plakken" }).catch((e) => spoor(`tussenstand bewaren mislukt: ${e.message ?? e}`));
      const d = await m.run(p, metStandaard(m.opties, cellen[i].opties)).finally(() => (wacht ? wisVervolg() : null)), ingesteld = beschrijfOpties(m.opties, cellen[i].opties);
      Object.assign(p, d); snap.set(st.ref, p); pakket = st.zijcel ? pakket : p; spoor(`stap ${i + 1} ${m.id}: klaar`);
      // Wat hierna niemand meer nodig heeft, gaat het geheugen uit: de gedecodeerde opname, en op zuinige toestellen het model.
      if (!nodigLater(i, "audio")) for (const x of snap.values()) delete x.audio;
      if (geheugen.zuinig && !geheugen.apple && i < alle.length - 1) { await geefAllesVrij(); await new Promise((r) => setTimeout(r, 150)); }
      const nieuw = d.tekst != null && d.tekst !== tekstVoor;
      const door = p.tekst == null ? "" : nieuw ? tl(`nieuwe tekst (${telWoorden(p.tekst)} woorden)`, `new text (${telWoorden(p.tekst)} words)`) : tl(`tekst ongewijzigd (${telWoorden(p.tekst)} woorden)`, `text unchanged (${telWoorden(p.tekst)} words)`);
      uitkomsten[i] = { id: m.id, ok: true, samenvatting: samenvatting(m, d, p), pakket: d, ms: performance.now() - tb, kreeg, ...(ingesteld.length ? { ingesteld } : {}), door, nieuw, labels: labels(p) };
      tekenKetting(); tekenLogboek(i);
    } catch (e) {
      console.error(m.id, e); spoor(`stap ${i + 1} ${m.id}: mislukt: ${e.message ?? e}`);
      // De pagina is van vóór een nieuwe uitrol: tussenstand bewaren, herladen (dat haalt de nieuwe versie op) en
      // verdergaan bij deze stap. Hooguit één keer per minuut, zodat een echte storing geen herlaadlus wordt.
      if (verouderd(e)) {
        let net = false; try { net = Date.now() - Number(sessionStorage.getItem("antbench.herstel") || 0) < 60_000; } catch {}
        if (!net) {
          try { sessionStorage.setItem("antbench.herstel", String(Date.now())); spoor("nieuwe versie op de server: pagina herladen en verder bij deze stap"); setStatus(tl("Er staat een nieuwe versie klaar; de pagina herlaadt en gaat verder…", "A new version is ready; the page reloads and continues…")); await bewaarVervolg({ korf: korfData(), ketting: alleIds(), invoer, uitkomsten: uitkomsten.slice(0, i), vanaf: i, reden: "versie" }); location.reload(); await new Promise(() => {}); }
          catch (x) { spoor(`herstellen mislukt: ${x.message ?? x}`); }
        }
        uitkomsten[i] = { id: m.id, ok: false, samenvatting: tl("mislukt: de pagina is van een vorige versie", "failed: the page is from an earlier version"), pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(VEROUDERD_TEKST); break;
      }
      uitkomsten[i] = { id: m.id, ok: false, samenvatting: tl(`mislukt: ${e.message ?? e}`, `failed: ${e.message ?? e}`), pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(tl(`${m.naam} mislukt: ${e.message ?? e}`, `${m.naam} failed: ${e.message ?? e}`)); if (!st.zijcel) break;
    }
  }
  // Het eindpakket: dat van de laatste bij waar niemand meer honing uit haalt en die gelukt is.
  const eindBij = bladeren().filter((i) => uitkomsten[i]?.ok).pop() ?? uitkomsten.map((u, i) => (u?.ok ? i : -1)).filter((i) => i >= 0).pop();
  pakket = (eindBij != null ? snap.get(`c${eindBij}`) : null) ?? pakket;
  await new Promise((r) => setTimeout(r, 50));
  const net = netSummary(t0), geslaagd = uitkomsten.filter((u) => u?.ok).length, totaal = stappen().length;
  if (geslaagd === totaal && gebruik) setStatus(tl(`Klaar in ${((performance.now() - t0) / 1000).toFixed(0)} s.${net.text.includes("api.anthropic.com") ? " De tekst is naar Anthropic gestuurd voor het verslag." : ""}`, `Done in ${((performance.now() - t0) / 1000).toFixed(0)} s.${net.text.includes("api.anthropic.com") ? " The text was sent to Anthropic for the report." : ""}`));
  else if (geslaagd === totaal) setStatus(tl(`Korf klaar in ${((performance.now() - t0) / 1000).toFixed(1)} s · ${net.text}${navigator.onLine ? "" : " · offline"}`, `Hive done in ${((performance.now() - t0) / 1000).toFixed(1)} s · ${net.text}${navigator.onLine ? "" : " · offline"}`));
  $("progress").classList.remove("on"); setProgress(0);
  spoorKlaar(`einde: ${geslaagd} van ${totaal} stappen gelukt`);
  bezig = false; stopNet(); tekenKetting();
  eindpakket = pakket; tekenLogboek();
  if (gebruik) $("eindresultaat").scrollIntoView({ block: "start", behavior: "smooth" });
  window.__pakket = pakket;
  if (archiefInstelling.aan && geslaagd) {
    try { const c = claudeInstelling; await bewaarSessie({ korf: korfData(), titel: `${receptVan()?.naam ?? alleIds().map((k) => byId[k].naam).join(" · ")} · ${invoer.file ? basisnaam() : invoer.tekst.trim().slice(0, 40).replace(/\s+\S*$/, "").replace(/[.,;:!?]+$/, "") + "…"}`, ketting: alleIds(), invoer, uitkomsten, eindpakket: pakket, versie: VERSION, claude: alleIds().some((id) => byId[id].extern) ? { model: c.model, context: c.context, woordenlijst: c.woordenlijst, sjabloon: c.sjabloon } : null }); tekenArchief(); }
    catch (e) { console.error("archief", e); setStatus(tl(`${$("status").textContent} Bewaren in het archief lukte niet: ${e.message ?? e}`, `${$("status").textContent} Saving to the archive failed: ${e.message ?? e}`)); }
  }
}

// --- Uitkomst ----------------------------------------------------------------------------
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inregel = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(new RegExp(CODE, "g"), "<mark>$&</mark>");
/** Onze lichte markdown als HTML: koppen, lijsten, tabellen, vet en gemarkeerde plaatshouders. */
function md(t) {
  const uit = []; let tabel = null, lijst = false;
  const sluit = () => { if (tabel) { uit.push(`<table class="mdtabel">${tabel.join("")}</table>`); tabel = null; } if (lijst) { uit.push("</ul>"); lijst = false; } };
  for (const raw of t.split("\n")) {
    const r = raw.trimEnd();
    if (/^\|.*\|$/.test(r)) { if (lijst) sluit(); if (/^\|\s*:?-{2,}/.test(r)) continue; const c = r.slice(1, -1).split("|").map((x) => inregel(x.trim())); (tabel ??= []).push(`<tr>${c.map((x) => (tabel?.length ? `<td>${x}</td>` : `<th>${x}</th>`)).join("")}</tr>`); continue; }
    if (/^[-*•] /.test(r)) { if (tabel) sluit(); if (!lijst) { uit.push("<ul>"); lijst = true; } uit.push(`<li>${inregel(r.slice(2))}</li>`); continue; }
    sluit();
    const k = /^(#{1,3}) (.+)$/.exec(r);
    if (k) uit.push(`<div class="mdkop k${k[1].length}">${inregel(k[2])}</div>`);
    else uit.push(r.trim() ? `<div>${inregel(r)}</div>` : `<div class="wit"></div>`);
  }
  sluit();
  return uit.join("");
}
/** Eén onderdeel van het pakket in woorden: "tekst (412 woorden)". */
function beschrijf(k, p) {
  if (k === "tekst") return tl(`tekst (${telWoorden(p.tekst)} woorden)`, `text (${telWoorden(p.tekst)} words)`);
  if (k === "audio") return `audio (${fmt(p.audio.duration)})`;
  if (k === "beeld") return SLEUTELS.beeld;
  return SLEUTELS[k] ?? k;
}
/** De labels die op dit moment op het pakket zitten. */
function labels(p) {
  const l = [];
  if (p.taal) l.push(`${tl("taal", "language")}: ${p.taal}`);
  if (p.onderwerpen?.length) l.push(tl(`onderwerp: ${p.onderwerpen[0].name}`, `topic: ${p.onderwerpen[0].name}`));
  if (p.pgg) l.push(tl(`${p.pgg.length} persoonsgegevens gemaskeerd${p.uitNamenlijst ? ` (${p.uitNamenlijst}× uit je namenlijst)` : ""}`, `${p.pgg.length} personal data items masked${p.uitNamenlijst ? ` (${p.uitNamenlijst}× from your name list)` : ""}`));
  if (p.stopwoorden) l.push(tl(`${p.stopwoorden.length} stopwoordjes`, `${p.stopwoorden.length} filler words`));
  if (p.toon) l.push(p.toon.letOp ? tl("toon: let op", "tone: note") : tl("toon: in orde", "tone: fine"));
  if (p.gezichten) l.push(tl(`${p.gezichten} gezichten vervaagd`, `${p.gezichten} faces blurred`));
  if (p.claude) l.push(tl("verslag door Claude", "report by Claude"));
  if (p.teruggezet != null) l.push(tl("namen teruggezet", "names restored"));
  if (p.sprekerAantal) l.push(`${p.sprekerAantal} ${tl("sprekers", "speakers")}`);
  if (p.tags?.length) l.push(`${p.tags.length} ${tl("trefwoorden", "keywords")}`);
  if (p.nsfw != null) l.push(p.nsfw ? tl("delen: liever niet", "sharing: better not") : tl("delen: ok", "sharing: ok"));
  return l;
}
let eindpakket = null;
const KORT = 320;
/** Het logboek: per kraal een kaart met wat hij kreeg, wat hij opleverde en wat er doorgaat. Verschijnt tijdens het rijgen. */
function tekenLogboek(nieuwste = null) {
  const box = $("uitkomst"); box.replaceChildren();
  if (!uitkomsten.some(Boolean)) { box.textContent = bezig ? tl("Bezig…", "Working…") : tl("Nog geen honing.", "No honey yet."); $("acties").style.display = "none"; return; }
  uitkomsten.forEach((u, i) => { if (u) box.append(kaart(i)); });
  if (eindpakket && !bezig) {
    const e = document.createElement("div"); e.className = "stap eind";
    const l = labels(eindpakket);
    e.innerHTML = `<div class="kop"><span class="nr">🎁</span><b>${tl("Aan het eind in het pakket", "In the package at the end")}</b></div>`;
    const p = document.createElement("div"); p.className = "door"; p.textContent = [eindpakket.tekst != null ? tl(`tekst (${telWoorden(eindpakket.tekst)} woorden)`, `text (${telWoorden(eindpakket.tekst)} words)`) : null, ...l, eindpakket.spraak ? SLEUTELS.spraak : null].filter(Boolean).join(" · ") || tl("niets", "nothing"); e.append(p); box.append(e);
  }
  $("acties").style.display = uitkomsten.some((u) => u?.ok) ? "" : "none";
  const ie = alleIds().findIndex((id) => byId[id].extern);
  $("opnieuw-claude").style.display = !bezig && ie > 0 && uitkomsten.slice(0, ie).length === ie && uitkomsten.slice(0, ie).every((u) => u?.ok) ? "" : "none";
  $("opnieuw-claude").onclick = () => draai(ie);
  tekenEind();
  if (nieuwste != null && !gebruik) box.children[nieuwste]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
/** Gebruikersscherm: alleen wat de korf uiteindelijk opleverde. */
function tekenEind() {
  const box = $("eindresultaat"); if (!gebruik) return;
  box.replaceChildren(); box.className = "alleen-gebruik";
  const mis = uitkomsten.find((u) => u && !u.ok);
  if (mis) { const p = document.createElement("p"); p.className = "let-op"; p.textContent = tl(`Gestopt bij ${byId[mis.id].naam}: ${mis.samenvatting}`, `Stopped at ${byId[mis.id].naam}: ${mis.samenvatting}`); box.append(p); }
  if (bezig || !eindpakket) { if (!mis) { box.textContent = bezig ? tl("Bezig…", "Working…") : tl("Nog niets gemaakt.", "Nothing made yet."); box.classList.add("small"); } return; }
  const klaar = bladeren().filter((j) => uitkomsten[j]?.ok), i = klaar.pop(); if (i == null) return;
  const u = uitkomsten[i], m = byId[u.id], tk = u.pakket.beoordeling ?? (m.out.includes("tekst") ? u.pakket.tekst : null);
  if (tk != null && !u.pakket.passages) { const p = document.createElement("div"); p.className = "tekstblok eind"; p.innerHTML = md(tk); box.append(p); }
  else { const oud = gekozenKraal; gekozenKraal = i; box.append(kaart(i)); gekozenKraal = oud; }
  // Andere eindjes van de korf: bijen waar geen andere bij meer honing uit haalt.
  for (const n of klaar) { const oud = gekozenKraal; gekozenKraal = n; box.append(kaart(n)); gekozenKraal = oud; }
}
function kaart(i) {
  const u = uitkomsten[i], m = byId[u.id], d = u.pakket, open = gekozenKraal === i;
  const k = document.createElement("div"); k.className = "stap" + (u.ok ? "" : " mislukt") + (open ? " gekozen" : ""); k.style.setProperty("--c", kleur[m.groep]); k.dataset.i = i;
  const kop = document.createElement("div"); kop.className = "kop";
  const zj = i;
  kop.innerHTML = `<span class="nr${zj >= 0 ? " hexnr" : ""}">${zj >= 0 ? `⬡${zj + 1}` : i + 1}</span><b>${ICOON[m.groep]} ${m.naam}</b><span class="tijd">${u.ms ? `${(u.ms / 1000).toFixed(1)} s` : ""}</span>`;
  if (zj >= 0) k.classList.add("zijkaart");
  kop.onclick = () => toonUitkomst(open ? null : i); k.append(kop);
  const voeg = (titel, node) => { const el = document.createElement("div"); el.className = "deel"; if (titel) { const t = document.createElement("div"); t.className = "deeltitel"; t.textContent = titel; el.append(t); } el.append(node); k.append(el); };
  const tabel = (rijen) => { const t = document.createElement("table"); for (const [a, b] of rijen) { const r = t.insertRow(); r.insertCell().textContent = a; r.insertCell().textContent = b; } return t; };
  const tekstblok = (t, titel) => {
    const p = document.createElement("div"); p.className = "tekstblok";
    if (open || t.length <= KORT) p.innerHTML = md(t);
    else { p.innerHTML = md(t.slice(0, KORT).replace(/\s+\S*$/, "")) + "… "; const b = document.createElement("button"); b.className = "meer"; b.textContent = tl(`toon alles (${telWoorden(t)} woorden)`, `show all (${telWoorden(t)} words)`); b.onclick = () => toonUitkomst(i); p.append(b); }
    voeg(titel, p);
  };
  if (!u.ok) { const p = document.createElement("p"); p.textContent = u.samenvatting; voeg("", p); return k; }
  if (u.kreeg) { const p = document.createElement("div"); p.className = "kreeg"; p.textContent = tl(`Kreeg: ${u.kreeg}`, `Received: ${u.kreeg}`); k.append(p); }
  if (u.ingesteld?.length) { const p = document.createElement("div"); p.className = "kreeg"; p.textContent = `⚙ ${u.ingesteld.join(" · ")}`; k.append(p); }
  if (d.overgeslagen) { const p = document.createElement("p"); p.textContent = tl(`Overgeslagen: ${d.overgeslagen}.`, `Skipped: ${d.overgeslagen}.`); voeg("", p); }
  if (d.beoordeling) tekstblok(d.beoordeling, tl("Beoordeling", "Assessment"));
  if (d.taal) voeg("", tabel([[tl("Taal", "Language"), d.taal]]));
  if (d.stopwoorden) voeg(tl("Stopwoordjes", "Filler words"), tabel([[tl("Aantal", "Count"), d.stopwoorden.length], [tl("Per minuut", "Per minute"), d.stopDuur ? (d.stopwoorden.length / (d.stopDuur / 60)).toFixed(1) : "–"], ...(open ? d.stopwoorden : d.stopwoorden.slice(0, 5)).map((f) => [fmt(f.start), `${(f.end - f.start).toFixed(2)} s · ${Math.round(f.confidence * 100)} %`]), ...(!open && d.stopwoorden.length > 5 ? [["…", tl(`en nog ${d.stopwoorden.length - 5}`, `and ${d.stopwoorden.length - 5} more`)]] : [])]));
  if (d.toon) voeg(tl("Toon", "Tone"), tabel([[tl("Oordeel", "Verdict"), d.toon.letOp ? `${tl("let op", "note")}: ${d.toon.soort.join(", ")}` : tl("in orde", "fine")], ...(d.toon.doelwit.length ? [[tl("Gericht op", "Aimed at"), d.toon.doelwit.join(", ")]] : []), ...d.toon.scores.map(([k, v]) => [k, `${Math.round(v * 100)} %`])]));
  if (d.kolomBeeld) { u.kolomUrl ??= URL.createObjectURL(d.kolomBeeld); const im = document.createElement("img"); im.src = u.kolomUrl; im.className = "kaartbeeld"; im.id = "kolombeeld"; voeg(tl("Gevonden indeling, in leesvolgorde", "Layout found, in reading order"), im); }
  if (d.gezichten != null) { voeg("", tabel([[tl("Gezichten", "Faces"), d.gezichten || tl("geen gevonden; de foto gaat ongewijzigd door", "none found; the photo passes through unchanged")]])); if (d.bewerktBeeld) { u.beeldUrl ??= URL.createObjectURL(d.bewerktBeeld); const im = document.createElement("img"); im.src = u.beeldUrl; im.className = "kaartbeeld"; const a = document.createElement("a"); a.href = u.beeldUrl; a.download = "gezichten-vervaagd.jpg"; a.textContent = tl("Bewerkte foto opslaan", "Save edited photo"); a.className = "small"; const w = document.createElement("div"); w.append(im, a); voeg(tl("Bewerkte foto", "Edited photo"), w); } }
  if (d.onderwerpen) voeg(tl("Onderwerpen", "Topics"), tabel(d.onderwerpen.map((t) => [t.name, `${Math.round(t.score * 100)} %`])));
  if (d.gliner) { const w = document.createElement("p"); w.className = "small"; w.textContent = d.gliner; voeg("GLiNER", w); }
  if (d.pgg) voeg(`${tl("Persoonsgegevens", "Personal data")} (${d.pgg.length})`, tabel((open ? d.pgg : d.pgg.slice(0, 5)).map((x) => [x.label, x.placeholder ?? x.original ?? ""]).concat(!open && d.pgg.length > 5 ? [["…", tl(`en nog ${d.pgg.length - 5}`, `and ${d.pgg.length - 5} more`)]] : [])));
  if (d.tags) voeg(tl("Trefwoorden", "Keywords"), tabel([["", d.tags.join(", ")]]));
  if (d.sprekers) voeg(tl("Sprekers", "Speakers"), tabel([[tl("Aantal", "Count"), d.sprekerAantal], [tl("Beurten", "Turns"), d.sprekers.length]]));
  if (d.nsfw != null) voeg(tl("Geschikt om te delen?", "Fit to share?"), tabel([[tl("Oordeel", "Verdict"), d.nsfw ? tl("liever niet", "better not") : tl("ja", "yes")], ["Score", `${Math.round(d.nsfwScore * 100)} %`]]));
  if (d.zekerheid != null && d.zekerheid < 70) { const w = document.createElement("p"); w.className = "let-op"; w.textContent = tl(`Let op: de herkenning is onzeker (${d.zekerheid} %). Fotografeer recht van boven, met het stuk beeldvullend en scherp, bij gelijkmatig licht.`, `Note: the recognition is uncertain (${d.zekerheid} %). Photograph straight from above, with the document filling the frame and sharp, in even light.`); voeg("", w); }
  if (d.passages) { voeg(tl(`Gevonden passages, beste eerst · ${d.zoekmodel}`, `Passages found, best first · ${d.zoekmodel}`), tabel(d.passages.map((x, j) => [tl(`[${j + 1}] passage ${x.nr} van ${x.van} · ${Math.round(x.score * 100)} %`, `[${j + 1}] passage ${x.nr} of ${x.van} · ${Math.round(x.score * 100)} %`), open ? x.tekst : x.tekst.slice(0, 160).replace(/\s+\S*$/, "") + (x.tekst.length > 160 ? "…" : "")]))); }
  else if (d.tekst != null && m.out.includes("tekst")) tekstblok(d.tekst, tl(`${d.pgg ? "Gemaskeerde tekst" : "Nieuwe tekst"}${d.delen > 1 ? ` · gemaakt in ${d.delen} delen` : ""}`, `${d.pgg ? "Masked text" : "New text"}${d.delen > 1 ? ` · made in ${d.delen} parts` : ""}`));
  if (d.geknipt) voeg(tl("Stopwoordjes weggeknipt", "Filler words cut"), tabel([[tl("Aantal", "Count"), d.geknipt.aantal], ...(d.geknipt.stand ? [[tl("Stand", "Setting"), d.geknipt.stand]] : []), [tl("Korter", "Shorter"), tl(`${d.geknipt.seconden.toFixed(1)} s (van ${fmt(d.geknipt.was)} naar ${fmt(d.geknipt.was - d.geknipt.seconden)})`, `${d.geknipt.seconden.toFixed(1)} s (from ${fmt(d.geknipt.was)} to ${fmt(d.geknipt.was - d.geknipt.seconden)})`)], [tl("Knipgrenzen", "Cut boundaries"), d.geknipt.metWoorden ? tl("langs de woorden uit het transcript", "along the words from the transcript") : tl("op het geluid, zonder transcript", "by sound, without transcript")], ...(open ? d.geknipt.waar : d.geknipt.waar.slice(0, 5)).map((x) => [fmt(x.start), `${(x.end - x.start).toFixed(2)} s`]), ...(!open && d.geknipt.waar.length > 5 ? [["…", tl(`en nog ${d.geknipt.waar.length - 5}`, `and ${d.geknipt.waar.length - 5} more`)]] : [])]));
  if (d.geknipt && d.tekst != null) tekstblok(d.tekst, tl("Tekst zonder stopwoordjes", "Text without filler words"));
  if (d.voorgelezen) {
    const w = document.createElement("div"); w.className = "row";
    const lees = document.createElement("button"); lees.textContent = tl("▶ Lees voor", "▶ Read aloud"); lees.onclick = (e) => { e.stopPropagation(); toestelstem(d.voorleestekst ?? "").catch((x) => setStatus(tl(`Voorlezen mislukt: ${x.message}`, `Reading aloud failed: ${x.message}`))); };
    const stop = document.createElement("button"); stop.textContent = "■ Stop"; stop.onclick = (e) => { e.stopPropagation(); speechSynthesis.cancel(); };
    w.append(lees, stop); voeg(tl(`Voorgelezen met de stem van dit toestel: ${d.voorgelezen.stem}${d.voorgelezen.lokaal ? "" : " (deze stem gebruikt mogelijk een online dienst van de fabrikant)"}`, `Read aloud with this device's voice: ${d.voorgelezen.stem}${d.voorgelezen.lokaal ? "" : " (this voice may use an online service of the manufacturer)"}`), w);
    const n = document.createElement("div"); n.className = "kreeg"; n.textContent = tl("Hoor je niets? Tik op Lees voor. De toestelstem levert geen geluidsbestand; kies Nathalie als je een wav wilt bewaren.", "Hear nothing? Tap Read aloud. The device voice gives no audio file; choose Nathalie if you want to keep a wav."); k.append(n);
  }
  if (d.spraak) { u.spraakUrl ??= URL.createObjectURL(d.spraak); const a = document.createElement("audio"); a.controls = true; a.src = u.spraakUrl; voeg(tl("Spraak", "Speech"), a); }
  if (d.claude) { const w = document.createElement("div"); w.className = "kreeg"; w.textContent = tl(`${d.claude.model} · ${d.claude.tin.toLocaleString("nl")} tokens in, ${d.claude.tuit.toLocaleString("nl")} uit · ongeveer $${d.claude.dollar.toFixed(d.claude.dollar < 0.1 ? 3 : 2)} · ${d.claude.bewaring} door Anthropic${d.claude.afgekapt ? " · het antwoord is afgekapt" : ""}`, `${d.claude.model} · ${d.claude.tin.toLocaleString("en")} tokens in, ${d.claude.tuit.toLocaleString("en")} out · about $${d.claude.dollar.toFixed(d.claude.dollar < 0.1 ? 3 : 2)} · ${d.claude.bewaring} by Anthropic${d.claude.afgekapt ? " · the answer was cut off" : ""}`); k.append(w); }
  if ((d.claude || d.viaApp) && PLAATSHOUDER.test(d.tekst ?? "")) { const w = document.createElement("div"); w.className = "kreeg"; w.textContent = tl("De namen staan hier nog als code, zo kwam het verslag terug. De bij Namen terugzetten vult ze in: bewaar het verslag vanaf die kaart.", "The names are still codes here; that is how the report came back. The Restore names bee fills them in: save the report from that card."); k.append(w); }
  if (d.teruggezet != null) {
    const regel = (tekst, klas = "kreeg") => { const w = document.createElement("div"); w.className = klas; w.textContent = tekst; k.append(w); };
    regel(tl(`Teruggezet op dit toestel: ${d.teruggezet}.${d.nietTerug ? ` ${d.nietTerug} plaatshouders staan er nog: die kwamen niet uit de maskering.` : ""}`, `Put back on this device: ${d.teruggezet}.${d.nietTerug ? ` ${d.nietTerug} placeholders remain: they did not come from the masking.` : ""}`));
    if (d.onbekendeCodes?.length) regel(tl(`Let op: onbekende codes, ze staan nog in de tekst: ${d.onbekendeCodes.join(", ")}. Het taalmodel verhaspelde ze, of dit antwoord hoort bij een andere tekst.`, `Note: unknown codes, still in the text: ${d.onbekendeCodes.join(", ")}. The language model garbled them, or this answer belongs to another text.`), "let-op");
    if (d.ongebruikt?.length) regel(tl(`Niet overgenomen in het antwoord: ${(open ? d.ongebruikt : d.ongebruikt.slice(0, 8)).join(", ")}${!open && d.ongebruikt.length > 8 ? ` en nog ${d.ongebruikt.length - 8}` : ""}.`, `Not used in the answer: ${(open ? d.ongebruikt : d.ongebruikt.slice(0, 8)).join(", ")}${!open && d.ongebruikt.length > 8 ? ` and ${d.ongebruikt.length - 8} more` : ""}.`));
  }
  if (d.uitgesneden || d.weggelaten) { const w = document.createElement("div"); w.className = "kreeg"; w.textContent = [d.uitgesneden ? tl("Alleen het tekstblok gelezen; wat eromheen stond is weggelaten.", "Only the text block was read; what was around it has been left out.") : "", d.weggelaten ? tl(`${d.weggelaten} losse tekens aan de rand weggelaten.`, `${d.weggelaten} stray characters at the edge left out.`) : ""].filter(Boolean).join(" "); k.append(w); }
  if (open && d.ruw && (d.uitgesneden || d.weggelaten)) { const det = document.createElement("details"); det.innerHTML = tl(`<summary>Wat de OCR op de hele foto las</summary>`, `<summary>What OCR read on the whole photo</summary>`); const p = document.createElement("div"); p.className = "tekstblok"; p.innerHTML = md(d.ruw); det.append(p); voeg("", det); }
  if (open && d.origineel) { const det = document.createElement("details"); det.innerHTML = tl(`<summary>Welke honing deze bij kreeg</summary>`, `<summary>What honey this bee received</summary>`); const p = document.createElement("div"); p.className = "tekstblok"; p.innerHTML = md(d.origineel); det.append(p); voeg("", det); }
  if (open && i > 0 && !bezig) { const b = document.createElement("button"); b.className = "meer"; b.textContent = tl("Opnieuw vanaf deze stap", "Again from this step"); b.title = tl("De stappen hiervoor blijven staan; handig na het aanpassen van het sjabloon of de context", "The steps before this one stay; handy after changing the template or the context"); b.onclick = (e) => { e.stopPropagation(); draai(i); }; voeg("", b); }
  if (u.door) { const p = document.createElement("div"); p.className = "door" + (u.nieuw ? " nieuw" : ""); p.textContent = tl(`Geeft door: ${u.door}${u.labels?.length ? ` · labels: ${u.labels.join(", ")}` : ""}`, `Passes on: ${u.door}${u.labels?.length ? ` · labels: ${u.labels.join(", ")}` : ""}`); k.append(p); }
  return k;
}
/** Eén kraal uitklappen (of met null alles weer inklappen). */
function toonUitkomst(i) {
  if (i != null && !uitkomsten[i]) return;
  gekozenKraal = i;
  document.querySelectorAll(".cel[data-i]").forEach((b) => b.classList.toggle("gekozen", Number(b.dataset.i) === i));
  document.querySelectorAll(".cel").forEach((c) => c.classList.toggle("gekozen", Number(c.dataset.i) === i));
  tekenLogboek(i);
}

const basisnaam = () => (invoer.file?.name ?? "tekst").replace(/\.[^.]+$/, "");
/** Verslag van de hele korf als lichte markdown; vult optioneel een ZIP met de losse delen. */
function verslagMd(zip = null, kort = false) {
  const basis = basisnaam();
  // Eerlijk over wat het toestel verlaat: een kraal uit "Buiten het toestel" is een eigen keuze en gaat wél naar internet.
  const buiten = alleIds().filter((k) => byId[k].extern).map((k) => byId[k].naam);
  const waar = buiten.length ? tl(`op dit toestel, behalve ${buiten.length} zelf gekozen ${buiten.length === 1 ? "bij die" : "bijen die"} tekst naar internet ${buiten.length === 1 ? "stuurt" : "sturen"}: ${buiten.join(", ")}`, `on this device, except ${buiten.length} self-chosen ${buiten.length === 1 ? "bee that sends" : "bees that send"} text to the internet: ${buiten.join(", ")}`) : tl("alles op dit toestel", "everything on this device");
  const verslag = [`# ${tl("Korf", "Hive")} — ${basis}`, "", `${new Date().toLocaleString(LOC)} · ${VERSION} · ${waar}`, "", ...cellen.map((x, j) => tl(`⬡${j + 1} ${byId[x.id].naam}, uit ${x.bron.map((b) => refNaam(refVan(b))).join(" + ")}`, `⬡${j + 1} ${byId[x.id].naam}, from ${x.bron.map((b) => refNaam(refVan(b))).join(" + ")}`)), ""];
  uitkomsten.forEach((u, i) => {
    if (!u) return; const m = byId[u.id], d = u.pakket, nr = String(i + 1).padStart(2, "0");
    verslag.push(`## ${nr} ${m.naam} — ${u.samenvatting}`, "");
    if (u.kreeg) verslag.push(tl(`Kreeg: ${u.kreeg}`, `Received: ${u.kreeg}`), "");
    if (u.ingesteld?.length) verslag.push(`${tl("Ingesteld", "Settings")}: ${u.ingesteld.join(" · ")}`, "");
    if (d.tekst != null && m.out.includes("tekst")) { zip?.file(`${nr}-${m.id}.md`, d.tekst); verslag.push(kort && d.tekst.length > 1500 ? d.tekst.slice(0, 1500) + "…" : d.tekst, ""); }
    if (d.beoordeling) { zip?.file(`${nr}-${m.id}.md`, d.beoordeling); verslag.push(d.beoordeling, ""); }
    if (d.pgg?.length) verslag.push(tl("| Persoonsgegeven | Vervangen door |", "| Personal data | Replaced by |"), "|---|---|", ...d.pgg.map((x) => `| ${x.label} | ${x.placeholder ?? ""} |`), "");
    if (d.passages?.length) verslag.push(tl(`Vraag: ${eindpakket?.vraag ?? invoer.vraag}`, `Question: ${eindpakket?.vraag ?? invoer.vraag}`), "");
    if (d.onderwerpen?.length) verslag.push(tl("| Onderwerp | Score |", "| Topic | Score |"), "|---|---|", ...d.onderwerpen.map((t) => `| ${t.name} | ${Math.round(t.score * 100)} % |`), "");
    if (d.taal) verslag.push(`${tl("Taal", "Language")}: ${d.taal}`, "");
    if (d.spraak) zip?.file(`${nr}-${m.id}.wav`, d.spraak);
    if (u.door) verslag.push(`${tl("Geeft door", "Passes on")}: ${u.door}`, "");
    const rest = Object.fromEntries(Object.entries(d).filter(([k]) => !["tekst", "spraak", "audio", "origineel", "beoordeling", "codesleutel"].includes(k)));
    if (zip && Object.keys(rest).length) zip.file(`${nr}-${m.id}.json`, JSON.stringify(rest, null, 2));
  });
  return verslag.join("\n");
}
let gekozenKraal = null;
const PLAATSHOUDER = new RegExp(CODE);
/** Voetregel van Word en PDF: eerlijk over wat het toestel uit is gegaan. */
const herkomst = (tot) => { const u = uitkomsten.slice(0, tot + 1).filter((x) => x?.ok && byId[x.id].extern).pop(); if (!u) return undefined; const gemaskeerd = uitkomsten.slice(0, uitkomsten.indexOf(u)).some((x) => x?.ok && x.pakket.pgg); return tl(`verslag gemaakt door ${u.pakket.claude?.model ?? "Claude"} (Anthropic); daarvoor is ${gemaskeerd ? "de gemaskeerde tekst" : "de tekst, niet gemaskeerd,"} verstuurd`, `report made by ${u.pakket.claude?.model ?? "Claude"} (Anthropic); for this ${gemaskeerd ? "the masked text was" : "the text was sent unmasked"}${gemaskeerd ? " sent" : ""}`); };
$("bewaar-kraal").onclick = () => {
  const i = gekozenKraal ?? uitkomsten.map((u, j) => (u?.ok ? j : -1)).filter((j) => j >= 0).pop(); const u = uitkomsten[i]; if (!u) return;
  const m = byId[u.id], d = u.pakket, tekst = d.beoordeling ?? d.tekst ?? "";
  const md = [`# ${m.naam} — ${basisnaam()}`, "", `${new Date().toLocaleString(LOC)} · ${u.samenvatting} · ${VERSION}`, "", tekst].join("\n");
  const later = uitkomsten.findIndex((x, j) => j > i && x?.ok && x.id === "terugzetten");
  bewaar($("fmt").value, md, `${basisnaam()}__${m.id}`, herkomst(i)).then(() => { if (PLAATSHOUDER.test(tekst) && later >= 0) setStatus(tl("Opgeslagen met codes. Voor de versie met namen: tik op de kaart Namen terugzetten en bewaar opnieuw.", "Saved with codes. For the version with names: tap the Restore names card and save again.")); }).catch((e) => setStatus(tl(`Opslaan mislukt: ${e.message}`, `Saving failed: ${e.message}`)));
};
$("bewaar-verslag").onclick = () => bewaar($("fmt").value, verslagMd(), `${basisnaam()}__korf`, herkomst(uitkomsten.length - 1)).catch((e) => setStatus(tl(`Opslaan mislukt: ${e.message}`, `Saving failed: ${e.message}`)));

$("download").onclick = async () => {
  const zip = new JSZip(), basis = basisnaam();
  zip.file("verslag.md", verslagMd(zip, true));
  const blob = await zip.generateAsync({ type: "blob" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${basis}__korf.zip`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
};
const deel = async (url, wat) => { if (navigator.share) await navigator.share({ title: receptVan()?.naam ?? tl("Korf", "Hive"), url }).catch(() => {}); else { await navigator.clipboard.writeText(url); setStatus(tl(`${wat} gekopieerd.`, `${wat} copied.`)); } };
$("deel").onclick = () => deel(link(true), tl("Gebruikerslink", "User link"));
$("deel-studio").onclick = () => deel(link(false), tl("Studiolink", "Studio link"));
// Een korf als bestand: alleen de bijen, hun plek en hun bronnen. Geen invoer en geen uitkomsten.
$("korf-bewaar").onclick = () => {
  if (!cellen.length) return setStatus(tl("De korf is nog leeg.", "The hive is still empty."));
  const naam = receptVan()?.naam ?? alleIds().map((k) => byId[k].naam).join(" · ");
  const json = JSON.stringify({ soort: "hummingbees-korf", versie: 1, naam, korf: korfData() }, null, 2);
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = `${(receptVan()?.id ?? "korf").replace(/[^\w-]+/g, "-")}.korf.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$("korf-open").onclick = () => $("korf-bestand").click();
$("korf-bestand").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d?.soort !== "hummingbees-korf" || !Array.isArray(d.korf)) throw new Error(tl("dit is geen korfbestand", "this is not a hive file"));
    const nieuw = uitData(d.korf); if (!nieuw.length) throw new Error(tl("er staan geen bekende bijen in", "it holds no known bees"));
    pasAan = true; actief = null; cellen = nieuw; koppel = doelVak = null; laatst = cellen[cellen.length - 1] ?? null;
    wijzig(); tekenLogboek(); setStatus(tl(`Korf geopend: ${cellen.length} bijen.`, `Hive opened: ${cellen.length} bees.`));
  } catch (x) { setStatus(tl(`Openen mislukt: ${x.message}`, `Opening failed: ${x.message}`)); }
};
$("wis").onclick = () => { pasAan = true; actief = null; cellen = []; koppel = doelVak = laatst = null; uitkomsten = []; eindpakket = null; tekenKetting(); tekenLogboek(); bewaarHash(); };

// --- Spoor: liet de pagina het de vorige keer afweten? ------------------------------------------
(async () => {
  // Eerst: herlaadde de pagina zelf om geheugen vrij te maken? Dan de tussenstand terugzetten en verdergaan.
  const verder = await haalVervolg().catch(() => null);
  if (verder) {
    pasAan = true; actief = null; cellen = korfUit(verder); koppel = doelVak = null; invoer = { file: verder.invoer.file ?? null, tekst: verder.invoer.tekst ?? "", vraag: verder.invoer.vraag ?? "" };
    $("tekst").value = invoer.tekst; $("vraag").value = invoer.vraag;
    if (invoer.file) $("invoer-info").textContent = `${invoer.file.name} · ${grootte(invoer.file.size)} · ${SLEUTELS[soort(invoer.file)]}`;
    uitkomsten = verder.uitkomsten.map((u) => u && { ...u }); eindpakket = null; zetModus(); tekenKetting(); tekenLogboek();
    // Herladen geeft het geheugen van het vorige model op een iPhone niet meteen terug: de ene keer laadde het
    // volgende model daarna wel, de andere keer viel de pagina weg. Daarom eerst even wachten.
    draai(verder.vanaf, { vervolg: true, reden: verder.reden });
    return;
  }
  const v = vorigeKeer();
  if (v) {
    const tekst = spoorTekst(v), box = $("spoor");
    box.style.display = ""; $("spoor-tekst").textContent = tekst;
    $("spoor-laatste").textContent = v.regels.length ? v.regels[v.regels.length - 1][1] : tl("onbekend", "unknown");
    $("spoor-deel").onclick = async () => { if (navigator.share) await navigator.share({ title: "AntBench-spoor", text: tekst }).catch(() => {}); else { await navigator.clipboard.writeText(tekst); setStatus(tl("Spoor gekopieerd.", "Trace copied.")); } };
    $("spoor-kopie").onclick = async () => { await navigator.clipboard.writeText(tekst); $("spoor-kopie").textContent = tl("Gekopieerd", "Copied"); };
    $("spoor-sluit").onclick = () => { spoorWeg(); box.style.display = "none"; };
  }
})();
// --- Archief: sessies op dit toestel -----------------------------------------------------------
const dag = (t) => new Date(t).toLocaleString(LOC, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** Knop die pas bij de tweede tik iets doet; geen dialoogvenster nodig. */
function zeker(knop, doe) { const tekst = knop.textContent; let klaar = false; knop.onclick = () => { if (klaar) { klaar = false; knop.textContent = tekst; knop.classList.remove("rec"); doe(); return; } klaar = true; knop.textContent = tl("Zeker? Tik nog eens", "Sure? Tap again"); knop.classList.add("rec"); setTimeout(() => { if (klaar) { klaar = false; knop.textContent = tekst; knop.classList.remove("rec"); } }, 4000); }; }
async function tekenArchief() {
  const box = $("archief-lijst"); let alle;
  try { alle = await lijst(); } catch (e) { box.textContent = tl(`Het archief is op dit toestel niet beschikbaar (${e.message ?? e}).`, `The archive is not available on this device (${e.message ?? e}).`); return; }
  $("archief-aantal").textContent = alle.length ? `${alle.length} ${alle.length === 1 ? tl("sessie", "session") : tl("sessies", "sessions")} · ${grootte(alle.reduce((s, x) => s + (x.bytes ?? 0), 0))}` : tl("leeg", "empty");
  box.replaceChildren();
  if (!alle.length) { box.textContent = tl("Nog geen sessies. Na elke run komt hij hier te staan.", "No sessions yet. Each run appears here."); return; }
  for (const s of alle) {
    const r = document.createElement("div"); r.className = "sessie";
    const eind = [...s.uitkomsten].reverse().find((u) => u?.ok);
    const t = document.createElement("div"); t.className = "wat"; t.innerHTML = `<b></b><span class="small"></span>`;
    t.firstChild.textContent = s.titel; t.lastChild.textContent = tl(`${dag(s.datum)} · ${eind?.samenvatting ?? "niet afgemaakt"} · ${grootte(s.bytes ?? 0)}${s.invoer.nietBewaard ? " · zonder opname" : ""}`, `${dag(s.datum)} · ${eind?.samenvatting ?? "not finished"} · ${grootte(s.bytes ?? 0)}${s.invoer.nietBewaard ? " · without recording" : ""}`);
    const k = document.createElement("div"); k.className = "row";
    const o = document.createElement("button"); o.textContent = "Open"; o.onclick = () => openSessie(s.id);
    const z = document.createElement("button"); z.textContent = "ZIP"; z.title = tl("Deze sessie als bestand bewaren, als back-up of voor een ander toestel", "Save this session as a file, as a backup or for another device"); z.onclick = async () => { const a = document.createElement("a"); a.href = URL.createObjectURL(await alsZip(await haalSessie(s.id))); a.download = `sessie-${new Date(s.datum).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000); };
    const w = document.createElement("button"); w.textContent = tl("Wis", "Delete"); zeker(w, async () => { await wisSessie(s.id); tekenArchief(); });
    k.append(o, z, w); r.append(t, k); box.append(r);
  }
  const e = await ruimte(); if (e) $("archief-ruimte").textContent = tl(`Opslag van deze site: ${grootte(e.gebruikt)} gebruikt${e.blijvend ? "" : "; de browser mag dit bij ruimtegebrek wissen, dus bewaar wat belangrijk is ook als ZIP"}.`, `Storage for this site: ${grootte(e.gebruikt)} used${e.blijvend ? "" : "; the browser may clear this when space runs low, so also keep what matters as a ZIP"}.`);
}
/** Een bewaarde sessie terugzetten: korf, invoer, alle stappen en het resultaat. */
async function openSessie(id) {
  if (bezig) return; const s = await haalSessie(id); if (!s) return;
  pasAan = true; actief = null; cellen = korfUit(s); koppel = doelVak = null; invoer = { file: s.invoer.file ?? null, tekst: s.invoer.tekst ?? "", vraag: s.invoer.vraag ?? "" };
  $("tekst").value = invoer.tekst; $("vraag").value = invoer.vraag;
  const a = $("preview-audio"), img = $("preview-beeld"); a.style.display = img.style.display = "none";
  if (invoer.file && soort(invoer.file) === "audio") { a.src = URL.createObjectURL(invoer.file); a.style.display = ""; }
  if (invoer.file && soort(invoer.file) === "beeld") { img.src = URL.createObjectURL(invoer.file); img.style.display = ""; }
  $("invoer-info").textContent = tl(`sessie van ${dag(s.datum)}${invoer.file ? ` · ${invoer.file.name}` : s.invoer.nietBewaard ? " · opname niet bewaard" : ""}`, `session of ${dag(s.datum)}${invoer.file ? ` · ${invoer.file.name}` : s.invoer.nietBewaard ? " · recording not kept" : ""}`);
  uitkomsten = s.uitkomsten.map((u) => u && { ...u }); eindpakket = s.eindpakket; gekozenKraal = null;
  history.replaceState(null, "", `#korf=${korfHash()}${gebruik ? "&u=1" : ""}`); zetModus();
  tekenKetting(); tekenLogboek();
  setStatus(tl(`Sessie van ${dag(s.datum)} teruggehaald${s.versie && s.versie !== VERSION ? ` (gemaakt met ${s.versie})` : ""}.`, `Session of ${dag(s.datum)} restored${s.versie && s.versie !== VERSION ? ` (made with ${s.versie})` : ""}.`));
  (gebruik ? $("eindresultaat") : $("uitkomst")).scrollIntoView({ block: "start", behavior: "smooth" });
}
$("archief-aan").checked = archiefInstelling.aan; $("archief-aan").onchange = (e) => zetArchief("aan", e.target.checked);
$("archief-audio").checked = archiefInstelling.audio; $("archief-audio").onchange = (e) => zetArchief("audio", e.target.checked);
$("archief-dagen").value = String(archiefInstelling.dagen); $("archief-dagen").onchange = async (e) => { zetArchief("dagen", Number(e.target.value)); await ruimOp(); tekenArchief(); };
$("archief-import").onclick = () => $("archief-file").click();
$("archief-file").onchange = async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { const s = await uitZip(f); await tekenArchief(); setStatus(tl(`Sessie "${s.titel}" toegevoegd aan het archief.`, `Session "${s.titel}" added to the archive.`)); } catch (x) { setStatus(tl(`Importeren mislukt: ${x.message ?? x}`, `Import failed: ${x.message ?? x}`)); } };
zeker($("archief-wis"), async () => { await wisAlles(); tekenArchief(); setStatus(tl("Het archief op dit toestel is leeg.", "The archive on this device is empty.")); });
ruimOp().catch(() => 0).then((n) => { tekenArchief(); if (n) setStatus(tl(`${n} ${n === 1 ? "sessie" : "sessies"} ouder dan ${archiefInstelling.dagen} dagen uit het archief verwijderd.`, `${n} ${n === 1 ? "session" : "sessions"} older than ${archiefInstelling.dagen} days removed from the archive.`)); });

for (const [id, naam] of Object.entries(KNIPSTANDEN)) $("knip-stand").add(new Option(naam, id));
$("knip-stand").value = knipInstelling.stand; $("knip-stand").onchange = (e) => kiesKnip(e.target.value);
for (const [id, naam] of Object.entries(STEMMEN)) $("stem").add(new Option(naam, id));
$("stem").value = stemInstelling.stem; $("stem").onchange = (e) => kiesStem(e.target.value);
for (const [id, [naam]] of Object.entries(TESTOPDRACHTEN)) $("test-opdracht").add(new Option(naam, id));
const toonEigen = () => { $("test-eigen").style.display = testInstelling.opdracht === "eigen" ? "" : "none"; };
$("test-opdracht").value = testInstelling.opdracht; $("test-eigen").value = testInstelling.eigen; toonEigen();
$("test-opdracht").onchange = (e) => { kiesTest("opdracht", e.target.value); toonEigen(); };
$("test-eigen").oninput = (e) => kiesTest("eigen", e.target.value);
$("eigen-labels").value = eigenInstelling.labels; $("eigen-labels").oninput = (e) => zetEigen("labels", e.target.value);
$("eigen-drempel").value = eigenInstelling.drempel; $("eigen-drempel").onchange = (e) => zetEigen("drempel", e.target.value);
$("eigen-variant").value = eigenInstelling.variant; $("eigen-variant").onchange = (e) => zetEigen("variant", e.target.value);
$("zuinig").checked = geheugen.zuinig; $("zuinig").onchange = (e) => zetZuinig(e.target.checked);
// --- Instellingen --------------------------------------------------------------------------
$("llm").value = llmInstelling.maat; $("llm").onchange = (e) => kiesLlm(e.target.value); llmInstelling.luister = (m) => { $("llm").value = m; };
$("llm-info").hidden = !!navigator.gpu;

// --- Start ------------------------------------------------------------------------------------
$("rt").textContent = tl(`${VERSION} · ${navigator.gpu ? "WebGPU beschikbaar" : "WASM (CPU)"}`, `${VERSION} · ${navigator.gpu ? "WebGPU available" : "WASM (CPU)"}`);
tekenVoorraad(); tekenVerhalen(); laadHash(); zetModus(); tekenKetting(); tekenLogboek();
window.addEventListener("hashchange", () => { uitkomsten = []; eindpakket = null; laadHash(); zetModus(); tekenKetting(); tekenLogboek(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${BASE}sw.js?ant=${__ANT_WEB_VERSION__}`).catch(() => {});

// Taal wisselen: de kralen krijgen hun namen bij het laden, dus herladen (de korf staat in de adresbalk).
addEventListener("taal", () => { if (!bezig) location.reload(); });
