// Ketting: kralen uit de voorraad slepen in de volgorde die je wilt; elke kraal
// geeft zijn resultaat door aan de volgende. Alles lokaal in de browser.
import "./style.css";
import JSZip from "jszip";
import { $, BASE, VERSION, setStatus, setProgress, netSummary, verouderd, VEROUDERD_TEKST } from "../ui.js";
import { MODULES, GROEPEN, RECEPTEN, SLEUTELS, byId, startpakket, llmInstelling, kiesLlm, LLM_KEUZE, claudeInstelling, zetClaude, CLAUDE_MODELLEN, VOORBEELD_SJABLOON, stemInstelling, STEMMEN, kiesStem, ontgrendelToestelstem, toestelstem, KNIPSTANDEN, knipInstelling, kiesKnip } from "./modules.js";
import { fileToText } from "../engine.js";
import { t, taal, tl } from "../i18n.js";
const LOC = taal === "en" ? "en-GB" : "nl-NL";
import { fmt, grootte, geheugen, zetZuinig, geefAllesVrij, imageToPixels } from "../engine.js";
// Kralen zonder model: die kosten geen geheugen en hoeven op een iPhone geen schone pagina.
const LICHT = new Set(["actiepunten", "claude", "terugzetten"]);
let vuil = false;   // heeft deze pagina al een model geladen? (begint na elke herlaadbeurt weer op nee)

import { bewaar } from "../export.js";
import { spoor, spoorStart, spoorVervolg, spoorPauze, spoorKlaar, vorigeKeer, spoorWeg, spoorTekst } from "../spoor.js";
import { archiefInstelling, zetArchief, bewaarSessie, haalSessie, wisSessie, wisAlles, lijst, ruimOp, ruimte, alsZip, uitZip, bewaarVervolg, haalVervolg } from "./archief.js";

const ICOON = { lezen: "📄", luisteren: "🎙️", kijken: "📷", begrijpen: "🔍", schrijven: "✍️", vertalen: "🌐", spreken: "🔊", samen: "🤝", buiten: "☁️" };
const kleur = Object.fromEntries(GROEPEN.map(([id, , c]) => [id, c]));

let ketting = [];            // module-ids in volgorde: de hoofdtak
// De raat: zijcellen die aftakken van een kraal of cel en ook uit meer bronnen kunnen putten (samenvoegen).
// Elke zijcel is { id, van: ["h2", "z0", ...] }: hN is kraal N van de hoofdtak, zN zijcel N, "in" de invoer.
// Een zijcel put alleen uit kralen of uit zijcellen die vóór hem staan, dus de volgorde is altijd uitvoerbaar.
let zij = [];
let aftak = null, koppel = null;   // keuze in de studio: aftakken van een kraal/cel, of een bron toevoegen aan zijcel `koppel`
let invoer = { file: null, tekst: "", vraag: "" };
let uitkomsten = [];         // per stap (eerst de hoofdtak, dan de zijcellen): { id, ok, samenvatting, pakket (de toegevoegde velden), ms }
let bezig = false, recorder = null, chunks = [];

// --- Voorraad ------------------------------------------------------------------------
function tekenVoorraad() {
  const v = $("voorraad"); v.replaceChildren();
  for (const [gid, gnaam, c] of GROEPEN) {
    const sec = document.createElement("section"); sec.className = "groep"; sec.style.setProperty("--c", c);
    sec.innerHTML = `<h3><span class="ic">${ICOON[gid]}</span>${gnaam}</h3>`;
    for (const m of MODULES.filter((x) => x.groep === gid)) {
      const k = document.createElement("div"); k.className = "kraal" + (m.komt ? " komt" : ""); k.draggable = true; k.dataset.id = m.id; k.title = m.uitleg;
      k.innerHTML = `<span class="bol">${ICOON[gid]}</span><span class="naam">${m.naam}</span><span class="lev">${m.lev}</span>${m.komt ? `<span class="chip">${tl("komt", "coming")}</span>` : ""}<span class="io">${m.in.map((s) => SLEUTELS[s]).join(" + ") || "–"} → ${m.out.map((s) => SLEUTELS[s]).join(", ") || tl("oordeel", "verdict")}</span>`;
      k.ondragstart = (e) => { e.dataTransfer.setData("text/plain", "add:" + m.id); e.dataTransfer.effectAllowed = "copy"; };
      k.onclick = () => { if (aftak) { zij.push({ id: m.id, van: [aftak] }); aftak = null; uitkomsten = []; tekenKetting(); bewaarHash(); } else voegToe(m.id); };
      sec.append(k);
    }
    v.append(sec);
  }
}

// --- Ketting -------------------------------------------------------------------------
// Bij elke wijziging in de hoofdtak verhuizen de verwijzingen van de zijcellen mee (herijk).
const kaartNa = (oud) => { const k = {}; ketting.forEach((x, n) => { k[oud.indexOf(x)] = n; }); return k; };
function voegToe(id, index = ketting.length) { const oud = ketting.map((x, n) => ({ x, n })); ketting.splice(index, 0, id); const k = {}; oud.forEach(({ n }) => { k[n] = n >= index ? n + 1 : n; }); herijk(k); uitkomsten = []; tekenKetting(); bewaarHash(); }
function verwijder(i) { ketting.splice(i, 1); const k = {}; for (let n = 0; n <= ketting.length; n++) k[n] = n < i ? n : n === i ? null : n - 1; herijk(k); uitkomsten = []; tekenKetting(); bewaarHash(); }
function verplaats(van, naar) { if (naar < 0 || naar >= ketting.length) return; const volgorde = ketting.map((_, n) => n); const [x] = ketting.splice(van, 1); ketting.splice(naar, 0, x); const [o] = volgorde.splice(van, 1); volgorde.splice(naar, 0, o); const k = {}; volgorde.forEach((oudN, nieuwN) => { k[oudN] = nieuwN; }); herijk(k); uitkomsten = []; tekenKetting(); bewaarHash(); }

/** Wat er op elk punt in de ketting beschikbaar is, en of elke kraal past. */
function analyse() {
  const start = new Set(invoer.tekst.trim() ? ["tekst"] : invoer.file ? [soort(invoer.file)] : []);
  const beschikbaar = new Set(start); const past = [];
  for (const id of ketting) { const m = byId[id]; past.push(m.in.every((s) => beschikbaar.has(s))); for (const s of m.out) beschikbaar.add(s); }
  return { start, past, eind: beschikbaar };
}
function soort(file) {
  const n = file.name.toLowerCase(), t = file.type || "";
  if (t.startsWith("audio/") || t.startsWith("video/") || /\.(wav|mp3|m4a|aac|ogg|opus|flac|mp4|mov|webm|3gp)$/.test(n)) return "audio";
  if (t.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(n)) return "beeld";
  return "tekst";
}

// --- Raat: alle stappen, hoofdtak en zijcellen -------------------------------------------
const alleIds = () => [...ketting, ...zij.map((z) => z.id)];
/** Alle stappen in uitvoeringsvolgorde: eerst de hoofdtak, dan de zijcellen. */
function stappen() {
  return [...ketting.map((id, i) => ({ id, ref: `h${i}`, van: [i ? `h${i - 1}` : "in"], zijcel: false })),
          ...zij.map((z, j) => ({ id: z.id, ref: `z${j}`, van: z.van, zijcel: true, j }))];
}
const stapIndex = (r) => (r === "in" ? -1 : r[0] === "h" ? Number(r.slice(1)) : ketting.length + Number(r.slice(1)));
const refNaam = (r) => (r === "in" ? t("raat.invoer", "invoer") : r[0] === "h" ? `${Number(r.slice(1)) + 1}. ${byId[ketting[Number(r.slice(1))]]?.naam ?? "?"}` : `⬡${Number(r.slice(1)) + 1} ${byId[zij[Number(r.slice(1))]?.id]?.naam ?? "?"}`);
/** Na een wijziging in de hoofdtak: verwijzingen van zijcellen bijwerken. `kaart[oud] = nieuw` of null als de kraal weg is. */
function herijk(kaart) {
  const zet = (r) => { if (r[0] !== "h") return r; const n = kaart[Number(r.slice(1))]; return n == null ? null : `h${n}`; };
  for (const z of zij) {
    const oud = z.van; z.van = [...new Set(oud.map(zet).filter(Boolean))];
    if (!z.van.length) { const h = oud.find((r) => r[0] === "h"); const i = h ? Number(h.slice(1)) - 1 : -1; let n = null; for (let k = i; k >= 0 && n == null; k--) n = kaart[k]; z.van = [n == null ? "in" : `h${n}`]; }
  }
}
function verwijderZij(j) {
  zij.splice(j, 1);
  for (const z of zij) { z.van = z.van.flatMap((r) => (r[0] !== "z" ? [r] : Number(r.slice(1)) === j ? [] : [Number(r.slice(1)) > j ? `z${Number(r.slice(1)) - 1}` : r])); if (!z.van.length) z.van = [ketting.length ? `h${ketting.length - 1}` : "in"]; }
  aftak = koppel = null; uitkomsten = []; tekenKetting(); bewaarHash();
}
/** Wat in elke stap beschikbaar is, voor de kleur (past of past niet). */
function analyseRaat(start) {
  const beschikbaar = new Map([["in", new Set(start)]]), past = [];
  for (const st of stappen()) {
    const b = new Set(); for (const r of st.van) for (const x of beschikbaar.get(r) ?? []) b.add(x);
    const m = byId[st.id]; past.push(m.in.every((x) => b.has(x))); for (const x of m.out) b.add(x); beschikbaar.set(st.ref, b);
  }
  return { past, beschikbaar };
}
/** Hash-deel voor links: kralen van de hoofdtak, en de zijcellen als id@bron+bron;... */
const zijHash = () => (zij.length ? `&z=${zij.map((z) => `${z.id}@${z.van.join("+")}`).join(";")}` : "");
function leesZij(tekst) {
  const uit = [];
  for (const deel of (tekst ?? "").split(";").filter(Boolean)) {
    const [id, van] = deel.split("@"); if (!byId[id]) continue;   // URLSearchParams maakt van + een spatie
    const refs = (van ?? "").split(/[+ ]/).filter((r) => r === "in" || (/^h\d+$/.test(r) && Number(r.slice(1)) < ketting.length) || (/^z\d+$/.test(r) && Number(r.slice(1)) < uit.length));
    uit.push({ id, van: refs.length ? refs : ["in"] });
  }
  return uit;
}
function tekenRaat(start) {
  const box = $("raat"); if (!box) return; box.replaceChildren();
  box.style.display = zij.length || aftak || koppel != null ? "" : "none";
  const { past } = analyseRaat(start);
  const hint = document.createElement("p"); hint.className = "raat-hint small";
  hint.textContent = aftak ? t("raat.kiesKraal", `Kies een kraal uit de voorraad voor een zijcel na ${refNaam(aftak)}.`).replace("{na}", refNaam(aftak))
    : koppel != null ? t("raat.kiesBron", `Tik op een kraal of een eerdere cel die ook in ⬡${koppel + 1} moet uitkomen.`).replace("{cel}", `⬡${koppel + 1}`)
    : t("raat.uitleg", "Zijcellen leveren een tussenresultaat. Ze takken af van een kraal en kunnen uit meer bronnen putten.");
  box.append(hint);
  const rij = document.createElement("div"); rij.className = "cellen"; box.append(rij);
  zij.forEach((z, j) => {
    const m = byId[z.id], i = ketting.length + j, u = uitkomsten[i];
    const c = document.createElement("div");
    c.className = "cel" + (u ? (u.ok ? " klaar" : " mislukt") : "") + (past[i] ? "" : " past-niet") + (koppel === j ? " koppel" : "") + (aftak === `z${j}` ? " aftak" : "") + (gekozenKraal === i ? " gekozen" : "");
    c.style.setProperty("--c", kleur[m.groep]); c.dataset.i = i;
    c.innerHTML = `<span class="hex"><span>${ICOON[m.groep]}</span></span><span class="naam">⬡${j + 1} ${m.naam}</span><span class="van"></span><span class="sub"></span>
      <span class="knoppen"><button data-k="t" title="">⑂</button><button data-k="b" title="">＋</button><button data-k="x" title="">✕</button></span>`;
    c.querySelector(".van").textContent = `${t("raat.uit", "uit")}: ${z.van.map(refNaam).join(" + ")}`;
    c.querySelector(".sub").textContent = u ? u.samenvatting : past[i] ? m.out.map((x) => SLEUTELS[x]).join(", ") || t("raat.oordeel", "oordeel") : `${t("raat.mist", "mist")} ${m.in.map((x) => SLEUTELS[x]).join("+")}`;
    const [bt, bb, bx] = c.querySelectorAll("button");
    bt.title = t("raat.aftakTitel", "Nieuwe zijcel die hieruit put"); bb.title = t("raat.bronTitel", "Nog een bron toevoegen (samenvoegen)"); bx.title = t("raat.weg", "weg");
    c.onclick = (e) => {
      const k = e.target.closest("button")?.dataset.k;
      if (k === "x") return verwijderZij(j);
      if (k === "t") { aftak = aftak === `z${j}` ? null : `z${j}`; koppel = null; return tekenKetting(); }
      if (k === "b") { koppel = koppel === j ? null : j; aftak = null; return tekenKetting(); }
      if (koppel != null && koppel > j) { voegBronToe(`z${j}`); return; }
      toonUitkomst(i);
    };
    rij.append(c);
  });
}
function voegBronToe(r) {
  const z = zij[koppel]; if (!z) return;
  if (!z.van.includes(r)) z.van = z.van.filter((x) => x !== "in").concat(r);
  koppel = null; uitkomsten = []; tekenKetting(); bewaarHash();
}

function tekenKetting() {
  const lane = $("ketting"); lane.replaceChildren();
  const { start, past } = analyse();
  const s = document.createElement("div"); s.className = "startkraal" + (start.size ? " on" : "");
  s.innerHTML = `<span class="bol">${start.has("audio") ? "🎙️" : start.has("beeld") ? "📷" : start.size ? "📄" : "＋"}</span><span class="naam">${start.size ? [...start].map((x) => SLEUTELS[x]).join(", ") : tl("invoer", "input")}</span>`;
  lane.append(s);
  ketting.forEach((id, i) => {
    const m = byId[id], u = uitkomsten[i];
    const link = document.createElement("div"); link.className = "schakel " + (past[i] ? "ok" : "fout"); link.title = past[i] ? tl("past", "fits") : `${tl("mist", "missing")}: ${m.in.filter((x) => !analyse().eind.has(x)).map((x) => SLEUTELS[x]).join(", ") || tl("iets eerder in de ketting", "something earlier in the chain")}`; lane.append(link);
    const b = document.createElement("div"); b.className = "bead" + (m.komt ? " komt" : "") + (u ? (u.ok ? " klaar" : " mislukt") : "") + (past[i] ? "" : " past-niet"); b.style.setProperty("--c", kleur[m.groep]); b.dataset.i = i; b.draggable = true;
    b.innerHTML = `<span class="bol">${ICOON[m.groep]}</span><span class="naam">${m.naam}</span><span class="sub">${u ? u.samenvatting : gebruik ? "" : m.komt ? tl("bestaat nog niet", "does not exist yet") : past[i] ? m.out.map((x) => SLEUTELS[x]).join(", ") || tl("oordeel", "verdict") : tl("mist ", "missing ") + m.in.map((x) => SLEUTELS[x]).join("+")}</span>
      <span class="knoppen"><button title="${tl("naar links", "move left")}" data-k="l">‹</button><button title="${t("raat.aftakTitel", "Nieuwe zijcel die hieruit put")}" data-k="t">⑂</button><button title="${tl("naar rechts", "move right")}" data-k="r">›</button><button title="${tl("weg", "remove")}" data-k="x">✕</button></span>`;
    if (aftak === `h${i}`) b.classList.add("aftak");
    b.ondragstart = (e) => { e.dataTransfer.setData("text/plain", "move:" + i); e.dataTransfer.effectAllowed = "move"; };
    b.onclick = (e) => { const k = e.target.dataset.k; if (k === "x") verwijder(i); else if (k === "l") verplaats(i, i - 1); else if (k === "r") verplaats(i, i + 1); else if (k === "t") { aftak = aftak === `h${i}` ? null : `h${i}`; koppel = null; tekenKetting(); } else if (koppel != null) voegBronToe(`h${i}`); else toonUitkomst(i); };
    lane.append(b);
  });
  const eind = document.createElement("div"); eind.className = "eindkraal"; eind.innerHTML = `<span class="bol">🎁</span><span class="naam">${tl("uitkomst", "outcome")}</span>`; lane.append(eind);
  tekenRaat(start);
  $("vraag").style.display = alleIds().some((id) => byId[id].vraag) ? "" : "none";
  $("stem-rij").style.display = alleIds().some((id) => byId[id].stem) ? "" : "none";
  $("knip-rij").style.display = alleIds().some((id) => byId[id].knip) ? "" : "none";
  $("apple-noot").style.display = geheugen.apple && alleIds().filter((id) => !LICHT.has(id) && !byId[id].komt).length > 1 ? "" : "none";
  // gebruikersscherm: alleen de invoer tonen die deze ketting nodig heeft
  const nodig = gebruik ? byId[ketting[0]]?.in.find((x) => ["audio", "beeld", "tekst"].includes(x)) : null;
  $("rec").style.display = $("opname-rij").style.display = !nodig || nodig === "audio" ? "" : "none"; $("cam").style.display = !nodig || nodig === "beeld" ? "" : "none"; $("tekst").style.display = !nodig || nodig === "tekst" ? "" : "none";
  $("proef").href = link(true);
  $("claude-paneel").style.display = alleIds().some((id) => byId[id].extern) ? "" : "none";
  $("go").disabled = !ketting.length || !start.size || bezig;
  $("leeg").style.display = ketting.length ? "none" : "";
  $("aantal").textContent = ketting.length ? `${ketting.length} ${ketting.length === 1 ? tl("kraal", "bead") : tl("kralen", "beads")}${zij.length ? ` · ${zij.length} ${zij.length === 1 ? t("raat.zijcel", "zijcel") : t("raat.zijcellen", "zijcellen")}` : ""}` : "";
}

// Slepen op de ketting: positie uit de muis-x ten opzichte van de kralen.
const lane = $("ketting");
lane.addEventListener("dragover", (e) => { e.preventDefault(); lane.classList.add("over"); });
lane.addEventListener("dragleave", () => lane.classList.remove("over"));
lane.addEventListener("drop", (e) => {
  e.preventDefault(); lane.classList.remove("over");
  const d = e.dataTransfer.getData("text/plain"); if (!d) return;
  const beads = [...lane.querySelectorAll(".bead")];
  let index = beads.findIndex((b) => e.clientX < b.getBoundingClientRect().left + b.offsetWidth / 2); if (index < 0) index = beads.length;
  const [soortD, waarde] = d.split(":");
  if (soortD === "add") voegToe(waarde, index);
  else if (soortD === "move") { const van = Number(waarde); verplaats(van, index > van ? index - 1 : index); }
});

// --- Verhalen (recepten) --------------------------------------------------------------
function tekenVerhalen() {
  const v = $("verhalen"); v.replaceChildren();
  for (const r of RECEPTEN) {
    const b = document.createElement("button"); b.className = "verhaal"; b.textContent = r.naam; b.title = r.kralen.map((k) => byId[k].naam).join(" → ");
    b.onclick = () => { ketting = [...r.kralen]; zij = []; aftak = koppel = null; uitkomsten = []; tekenKetting(); bewaarHash(r.id); $("invoer-hint").textContent = tl(`Dit verhaal begint met ${SLEUTELS[r.invoer]}.`, `This story starts with ${SLEUTELS[r.invoer]}.`); };
    v.append(b);
  }
}
const receptVan = () => (zij.length ? null : RECEPTEN.find((r) => r.kralen.join() === ketting.join()));
function bewaarHash(recept) { history.replaceState(null, "", `#k=${ketting.join(",")}${zijHash()}${recept ? `&r=${recept}` : ""}`); }
/** Het gebruikersscherm: dezelfde ketting, zonder studio. Alleen invoer, start en resultaat, onder elkaar. */
let gebruik = false;
const link = (u) => `${location.origin}${location.pathname}#k=${ketting.join(",")}${zijHash()}${u ? "&u=1" : ""}`;
function zetModus() {
  gebruik = new URLSearchParams(location.hash.slice(1)).has("u");
  document.body.classList.toggle("gebruik", gebruik);
  $("stappen").open = !gebruik; $("go").textContent = gebruik ? "Start" : tl("Rijg en ga", "String and go");
  if (!gebruik) return;
  const extern = alleIds().some((id) => byId[id].extern), titel = receptVan()?.naam ?? tl("Ketting", "Chain");
  $("gebruik-titel").textContent = titel; document.title = titel;
  $("gebruik-uitleg").textContent = extern ? tl("Alles gebeurt op dit toestel, op één stap na: Verslag door Claude stuurt de tekst naar Anthropic. Je ziet eerst wat er verstuurd wordt.", "Everything happens on this device, except one step: Report by Claude sends the text to Anthropic. You see first what will be sent.") : tl("Alles gebeurt op dit toestel. Je opname, foto of tekst gaat niet naar een server.", "Everything happens on this device. Your recording, photo or text does not go to a server.");
  $("naar-studio").href = link(false);
  const nodig = byId[ketting[0]]?.in.find((x) => ["audio", "beeld", "tekst"].includes(x));
  setStatus({ audio: tl("Neem op of kies een geluidsbestand, en tik dan op Start.", "Record or choose an audio file, then tap Start."), beeld: tl("Maak een foto of kies een afbeelding, en tik dan op Start.", "Take a photo or choose an image, then tap Start."), tekst: tl("Typ of plak je tekst, of kies een bestand, en tik dan op Start.", "Type or paste your text, or choose a file, then tap Start.") }[nodig] ?? tl("Kies de invoer en tik op Start.", "Choose the input and tap Start."));
}
function laadHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const r = RECEPTEN.find((x) => x.id === h.get("r"));
  if (h.get("k")) ketting = h.get("k").split(",").filter((id) => byId[id]);
  else if (r) ketting = [...r.kralen];
  zij = h.get("k") ? leesZij(h.get("z")) : []; aftak = koppel = null;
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
const claudeInfo = () => { const m = CLAUDE_MODELLEN[claudeInstelling.model]; $("claude-info").textContent = tl(`${m.naam}: $${m.in} per miljoen tokens invoer, $${m.uit} uitvoer; ${m.bewaring} door Anthropic. ${claudeInstelling.sleutel ? "Sleutel staat op dit toestel." : "Nog geen sleutel ingevoerd."}`, `${m.naam}: $${m.in} per million input tokens, $${m.uit} output; ${m.bewaring} by Anthropic. ${claudeInstelling.sleutel ? "The key is on this device." : "No key entered yet."}`);
  $("claude-kort").textContent = claudeInstelling.sleutel ? tl(`${m.naam} · sleutel ingesteld · ${claudeInstelling.context.trim() ? "met projectcontext" : "zonder projectcontext"} · tik om te wijzigen`, `${m.naam} · key set · ${claudeInstelling.context.trim() ? "with project context" : "without project context"} · tap to change`) : tl("nog instellen: voer je API-sleutel in", "to set up: enter your API key"); };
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
claudeInstelling.bevestig = ({ tekst, model, gemaskeerd, aantalPgg }) => new Promise((klaar) => {
  const d = $("claude-dialoog"), woorden = tekst.split(/\s+/).filter(Boolean).length;
  $("claude-dialoog-info").innerHTML = tl(`${woorden} woorden naar <b>${model.naam}</b> (${model.bewaring}). `, `${woorden} words to <b>${model.naam}</b> (${model.bewaring}). `) + (gemaskeerd ? tl(`Er zijn ${aantalPgg} persoonsgegevens gemaskeerd; kijk of er nog namen of nummers in staan die niet weg mogen.`, `${aantalPgg} personal data items were masked; check whether any names or numbers remain that must not leave.`) : tl(`<b class="waarschuwing">Let op: deze tekst is niet gemaskeerd.</b> Zet <i>Persoonsgegevens maskeren</i> vóór deze kraal als er namen in staan.`, `<b class="waarschuwing">Note: this text is not masked.</b> Put <i>Mask personal data</i> before this bead if it contains names.`)) + (claudeInstelling.context.trim() ? tl(" De projectcontext en het sjabloon gaan ook mee.", " The project context and the template are sent too.") : tl(" Het sjabloon gaat ook mee.", " The template is sent too."));
  $("claude-dialoog-tekst").textContent = tekst;
  const sluit = (ja) => { d.close(); $("claude-stuur").onclick = $("claude-stop").onclick = d.oncancel = null; klaar(ja); };
  $("claude-stuur").onclick = () => sluit(true); $("claude-stop").onclick = () => sluit(false); d.oncancel = () => sluit(false);
  d.showModal();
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
  if (d.claude) return tl(`${telWoorden(d.tekst)} woorden · ${d.claude.model}`, `${telWoorden(d.tekst)} words · ${d.claude.model}`);
  if (d.teruggezet != null) return tl(`${d.teruggezet} ${d.teruggezet === 1 ? "plaatshouder" : "plaatshouders"} ingevuld`, `${d.teruggezet} ${d.teruggezet === 1 ? "placeholder" : "placeholders"} filled in`);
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
  bezig = false; $("progress").classList.remove("on"); setProgress(0); tekenKetting(); tekenLogboek();
  const a = $("verder");
  a.href = `${location.pathname}${location.search}#k=${ketting.join(",")}${zijHash()}${gebruik ? "&u=1" : ""}`;
  a.textContent = tl(`Ga verder met stap ${i + 1} van ${stappen().length}: ${m.naam} →`, `Continue with step ${i + 1} of ${stappen().length}: ${m.naam} →`);
  $("verder-rij").style.display = ""; $("go").disabled = true;
  setStatus(tl(`Stap ${i} is klaar. Tik op de knop: de volgende stap loopt in een nieuw tabblad, omdat een iPhone anders te weinig geheugen heeft.`, `Step ${i} is done. Tap the button: the next step runs in a new tab, because otherwise an iPhone runs out of memory.`));
  a.scrollIntoView({ block: "center", behavior: "smooth" });
  // Na de tik neemt het nieuwe tabblad het over; dit tabblad laat zijn modellen los door naar een lege melding te gaan.
  a.onclick = () => { spoor("getikt: nieuw tabblad geopend"); setTimeout(() => location.replace(`${BASE}verder.html`), 600); };
}
/** Rijgt de ketting. Met vanaf > 0 blijven de eerdere stappen staan en gaat het verder met wat die opleverden. */
async function draai(vanaf = 0, { vervolg = false, reden = "" } = {}) {
  if (bezig) return;
  if (alleIds().some((id) => byId[id].extern) && !claudeInstelling.sleutel) { $("claude-paneel").open = true; $("claude-sleutel").focus(); setStatus(tl("Voer eerst je eigen Anthropic API-sleutel in; hij blijft op dit toestel.", "First enter your own Anthropic API key; it stays on this device.")); return; }
  if (claudeInstelling.sleutel) $("claude-paneel").open = false;
  if (alleIds().some((id) => byId[id].stem)) ontgrendelToestelstem();
  if (uitkomsten.slice(0, vanaf).some((u) => !u?.ok)) vanaf = 0;
  const eerder = uitkomsten.slice(0, vanaf);
  bezig = true; uitkomsten = eerder; eindpakket = null; gekozenKraal = null; tekenKetting(); tekenLogboek(); $("go").disabled = true; $("progress").classList.add("on");
  const t0 = performance.now(); performance.clearResourceTimings();
  if (vervolg) spoorVervolg(`verder ${reden === "tabblad" ? "in een nieuw tabblad" : "na herladen"}, bij stap ${vanaf + 1}`);
  else await spoorStart(`${VERSION} · ketting ${ketting.join(",")}${vanaf ? ` vanaf stap ${vanaf + 1}` : ""} · zuinig ${geheugen.zuinig ? "aan" : "uit"} · invoer ${invoer.file ? `${soort(invoer.file)} ${grootte(invoer.file.size)} ${invoer.file.type}` : "getypte tekst"}`);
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
  catch (e) { setStatus(tl(`Invoer mislukt: ${e.message}`, `Input failed: ${e.message}`)); spoorKlaar(`invoer mislukt: ${e.message}`); bezig = false; tekenKetting(); return; }
  spoor(`invoer gelezen${pakket.audio ? `: ${fmt(pakket.audio.duration)} audio op ${pakket.audio.sampleRate} Hz` : ""}${zij.length ? ` · ${zij.length} zijcellen` : ""}`);
  const kaal = (i) => document.querySelectorAll(".bead")[i] ?? document.querySelector(`.cel[data-i="${i}"]`);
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
          await bewaarVervolg({ ketting, zij, invoer, uitkomsten, vanaf: i, reden: "tabblad" });
          spoorPauze(`wacht op een tik: verder in een nieuw tabblad bij stap ${i + 1} (${m.id})`);
          toonVerder(i, m); return;
        } catch (e) { spoor(`tussenstand bewaren mislukt: ${e.message ?? e}; verder in dit tabblad`); }
      }
      vuil = true;
    }
    kaal(i)?.classList.add("bezig");
    // Een zijcel die mislukt, laat de rest doorgaan; alleen een kraal van de hoofdtak stopt de ketting (en de zijcellen die eruit putten).
    const brontekort = st.van.find((r) => r !== "in" && !uitkomsten[stapIndex(r)]?.ok);
    if (brontekort) { uitkomsten[i] = { id: m.id, ok: false, samenvatting: `${t("raat.bronMislukt", "bron niet klaar")}: ${refNaam(brontekort)}`, pakket: {} }; tekenKetting(); tekenLogboek(i); if (!st.zijcel) break; continue; }
    if (m.komt) { uitkomsten[i] = { id: m.id, ok: false, samenvatting: tl("bestaat nog niet — de ketting stopt hier", "does not exist yet — the chain stops here"), pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(tl(`"${m.naam}" bestaat nog niet; tot hier gerijgd.`, `"${m.naam}" does not exist yet; strung up to here.`)); if (!st.zijcel) break; continue; }
    const p = bronVoor(st);
    const mist = m.in.filter((x) => p[x] == null);
    if (mist.length) { uitkomsten[i] = { id: m.id, ok: false, samenvatting: `${tl("mist", "missing")} ${mist.map((x) => SLEUTELS[x]).join(", ")}`, pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(tl(`"${m.naam}" mist ${mist.map((x) => SLEUTELS[x]).join(", ")}; ${st.zijcel ? "deze cel blijft leeg" : "de ketting stopt hier"}.`, `"${m.naam}" is missing ${mist.map((x) => SLEUTELS[x]).join(", ")}; ${st.zijcel ? "this cell stays empty" : "the chain stops here"}.`)); if (!st.zijcel) break; continue; }
    try {
      setStatus(`${i + 1}/${alle.length} ${st.zijcel ? `⬡${st.j + 1} ` : ""}${m.naam}…`); setProgress(0); spoor(`stap ${i + 1} ${m.id}${st.zijcel ? ` (zijcel uit ${st.van.join("+")})` : ""}: begin`);
      const kreeg = m.in.map((k) => beschrijf(k, p)).join(" + ") + (p.samengevoegd ? ` · ${t("raat.samengevoegd", "samengevoegd uit")} ${st.van.map(refNaam).join(" + ")}` : ""), tekstVoor = p.tekst;
      const d = await m.run(p);
      Object.assign(p, d); snap.set(st.ref, p); pakket = st.zijcel ? pakket : p; spoor(`stap ${i + 1} ${m.id}: klaar`);
      // Wat hierna niemand meer nodig heeft, gaat het geheugen uit: de gedecodeerde opname, en op zuinige toestellen het model.
      if (!nodigLater(i, "audio")) for (const x of snap.values()) delete x.audio;
      if (geheugen.zuinig && !geheugen.apple && i < alle.length - 1) { await geefAllesVrij(); await new Promise((r) => setTimeout(r, 150)); }
      const nieuw = d.tekst != null && d.tekst !== tekstVoor;
      const door = p.tekst == null ? "" : nieuw ? tl(`nieuwe tekst (${telWoorden(p.tekst)} woorden)`, `new text (${telWoorden(p.tekst)} words)`) : tl(`tekst ongewijzigd (${telWoorden(p.tekst)} woorden)`, `text unchanged (${telWoorden(p.tekst)} words)`);
      uitkomsten[i] = { id: m.id, ok: true, samenvatting: samenvatting(m, d, p), pakket: d, ms: performance.now() - tb, kreeg, door, nieuw, labels: labels(p) };
      tekenKetting(); tekenLogboek(i);
    } catch (e) {
      console.error(m.id, e); spoor(`stap ${i + 1} ${m.id}: mislukt: ${e.message ?? e}`);
      // De pagina is van vóór een nieuwe uitrol: tussenstand bewaren, herladen (dat haalt de nieuwe versie op) en
      // verdergaan bij deze stap. Hooguit één keer per minuut, zodat een echte storing geen herlaadlus wordt.
      if (verouderd(e)) {
        let net = false; try { net = Date.now() - Number(sessionStorage.getItem("antbench.herstel") || 0) < 60_000; } catch {}
        if (!net) {
          try { sessionStorage.setItem("antbench.herstel", String(Date.now())); spoor("nieuwe versie op de server: pagina herladen en verder bij deze stap"); setStatus(tl("Er staat een nieuwe versie klaar; de pagina herlaadt en gaat verder…", "A new version is ready; the page reloads and continues…")); await bewaarVervolg({ ketting, zij, invoer, uitkomsten: uitkomsten.slice(0, i), vanaf: i, reden: "versie" }); location.reload(); await new Promise(() => {}); }
          catch (x) { spoor(`herstellen mislukt: ${x.message ?? x}`); }
        }
        uitkomsten[i] = { id: m.id, ok: false, samenvatting: tl("mislukt: de pagina is van een vorige versie", "failed: the page is from an earlier version"), pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(VEROUDERD_TEKST); break;
      }
      uitkomsten[i] = { id: m.id, ok: false, samenvatting: tl(`mislukt: ${e.message ?? e}`, `failed: ${e.message ?? e}`), pakket: {} }; tekenKetting(); tekenLogboek(i); setStatus(tl(`${m.naam} mislukt: ${e.message ?? e}`, `${m.naam} failed: ${e.message ?? e}`)); if (!st.zijcel) break;
    }
  }
  pakket = snap.get(ketting.length ? `h${ketting.length - 1}` : "in") ?? pakket;
  await new Promise((r) => setTimeout(r, 50));
  const net = netSummary(t0), geslaagd = uitkomsten.filter((u) => u?.ok).length, totaal = stappen().length;
  if (geslaagd === totaal && gebruik) setStatus(tl(`Klaar in ${((performance.now() - t0) / 1000).toFixed(0)} s.${net.text.includes("api.anthropic.com") ? " De tekst is naar Anthropic gestuurd voor het verslag." : ""}`, `Done in ${((performance.now() - t0) / 1000).toFixed(0)} s.${net.text.includes("api.anthropic.com") ? " The text was sent to Anthropic for the report." : ""}`));
  else if (geslaagd === totaal) setStatus(tl(`Ketting klaar in ${((performance.now() - t0) / 1000).toFixed(1)} s · ${net.text}${navigator.onLine ? "" : " · offline"}`, `Chain done in ${((performance.now() - t0) / 1000).toFixed(1)} s · ${net.text}${navigator.onLine ? "" : " · offline"}`));
  $("progress").classList.remove("on"); setProgress(0);
  spoorKlaar(`einde: ${geslaagd} van ${totaal} stappen gelukt`);
  bezig = false; tekenKetting();
  eindpakket = pakket; tekenLogboek();
  if (gebruik) $("eindresultaat").scrollIntoView({ block: "start", behavior: "smooth" });
  window.__pakket = pakket;
  if (archiefInstelling.aan && geslaagd) {
    try { const c = claudeInstelling; await bewaarSessie({ zij, titel: `${receptVan()?.naam ?? ketting.map((k) => byId[k].naam).join(" → ")}${zij.length ? ` + ${zij.length} ⬡` : ""} · ${invoer.file ? basisnaam() : invoer.tekst.trim().slice(0, 40).replace(/\s+\S*$/, "").replace(/[.,;:!?]+$/, "") + "…"}`, ketting, invoer, uitkomsten, eindpakket: pakket, versie: VERSION, claude: alleIds().some((id) => byId[id].extern) ? { model: c.model, context: c.context, woordenlijst: c.woordenlijst, sjabloon: c.sjabloon } : null }); tekenArchief(); }
    catch (e) { console.error("archief", e); setStatus(tl(`${$("status").textContent} Bewaren in het archief lukte niet: ${e.message ?? e}`, `${$("status").textContent} Saving to the archive failed: ${e.message ?? e}`)); }
  }
}

// --- Uitkomst ----------------------------------------------------------------------------
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inregel = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[[A-Z_]+_\d+\]/g, "<mark>$&</mark>");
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
  if (!uitkomsten.some(Boolean)) { box.textContent = bezig ? tl("Bezig…", "Working…") : tl("Nog niets gerijgd.", "Nothing strung yet."); $("acties").style.display = "none"; return; }
  uitkomsten.forEach((u, i) => { if (u) box.append(kaart(i)); });
  if (eindpakket && !bezig) {
    const e = document.createElement("div"); e.className = "stap eind";
    const l = labels(eindpakket);
    e.innerHTML = `<div class="kop"><span class="nr">🎁</span><b>${tl("Aan het eind in het pakket", "In the package at the end")}</b></div>`;
    const p = document.createElement("div"); p.className = "door"; p.textContent = [eindpakket.tekst != null ? tl(`tekst (${telWoorden(eindpakket.tekst)} woorden)`, `text (${telWoorden(eindpakket.tekst)} words)`) : null, ...l, eindpakket.spraak ? SLEUTELS.spraak : null].filter(Boolean).join(" · ") || tl("niets", "nothing"); e.append(p); box.append(e);
  }
  $("acties").style.display = uitkomsten.some((u) => u?.ok) ? "" : "none";
  const ie = ketting.findIndex((id) => byId[id].extern);
  $("opnieuw-claude").style.display = !bezig && ie > 0 && uitkomsten.slice(0, ie).length === ie && uitkomsten.slice(0, ie).every((u) => u?.ok) ? "" : "none";
  $("opnieuw-claude").onclick = () => draai(ie);
  tekenEind();
  if (nieuwste != null && !gebruik) box.children[nieuwste]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
/** Gebruikersscherm: alleen wat de ketting uiteindelijk opleverde. */
function tekenEind() {
  const box = $("eindresultaat"); if (!gebruik) return;
  box.replaceChildren(); box.className = "alleen-gebruik";
  const mis = uitkomsten.slice(0, ketting.length).find((u) => u && !u.ok);
  if (mis) { const p = document.createElement("p"); p.className = "let-op"; p.textContent = tl(`Gestopt bij ${byId[mis.id].naam}: ${mis.samenvatting}`, `Stopped at ${byId[mis.id].naam}: ${mis.samenvatting}`); box.append(p); }
  if (bezig || !eindpakket) { if (!mis) { box.textContent = bezig ? tl("Bezig…", "Working…") : tl("Nog niets gemaakt.", "Nothing made yet."); box.classList.add("small"); } return; }
  const i = uitkomsten.slice(0, ketting.length).map((u, j) => (u?.ok ? j : -1)).filter((j) => j >= 0).pop(); if (i == null) return;
  const u = uitkomsten[i], m = byId[u.id], tk = u.pakket.beoordeling ?? (m.out.includes("tekst") ? u.pakket.tekst : null);
  if (tk != null && !u.pakket.passages) { const p = document.createElement("div"); p.className = "tekstblok eind"; p.innerHTML = md(tk); box.append(p); }
  else { const oud = gekozenKraal; gekozenKraal = i; box.append(kaart(i)); gekozenKraal = oud; }
  // Tussenresultaten: de zijcellen waar geen andere cel meer uit put.
  const gebruikt = new Set(zij.flatMap((z) => z.van));
  zij.forEach((z, j) => { const n = ketting.length + j; if (!gebruikt.has(`z${j}`) && uitkomsten[n]?.ok) { const oud = gekozenKraal; gekozenKraal = n; box.append(kaart(n)); gekozenKraal = oud; } });
}
function kaart(i) {
  const u = uitkomsten[i], m = byId[u.id], d = u.pakket, open = gekozenKraal === i;
  const k = document.createElement("div"); k.className = "stap" + (u.ok ? "" : " mislukt") + (open ? " gekozen" : ""); k.style.setProperty("--c", kleur[m.groep]); k.dataset.i = i;
  const kop = document.createElement("div"); kop.className = "kop";
  const zj = i - ketting.length;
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
  if (d.overgeslagen) { const p = document.createElement("p"); p.textContent = tl(`Overgeslagen: ${d.overgeslagen}.`, `Skipped: ${d.overgeslagen}.`); voeg("", p); }
  if (d.beoordeling) tekstblok(d.beoordeling, tl("Beoordeling", "Assessment"));
  if (d.taal) voeg("", tabel([[tl("Taal", "Language"), d.taal]]));
  if (d.stopwoorden) voeg(tl("Stopwoordjes", "Filler words"), tabel([[tl("Aantal", "Count"), d.stopwoorden.length], [tl("Per minuut", "Per minute"), d.stopDuur ? (d.stopwoorden.length / (d.stopDuur / 60)).toFixed(1) : "–"], ...(open ? d.stopwoorden : d.stopwoorden.slice(0, 5)).map((f) => [fmt(f.start), `${(f.end - f.start).toFixed(2)} s · ${Math.round(f.confidence * 100)} %`]), ...(!open && d.stopwoorden.length > 5 ? [["…", tl(`en nog ${d.stopwoorden.length - 5}`, `and ${d.stopwoorden.length - 5} more`)]] : [])]));
  if (d.toon) voeg(tl("Toon", "Tone"), tabel([[tl("Oordeel", "Verdict"), d.toon.letOp ? `${tl("let op", "note")}: ${d.toon.soort.join(", ")}` : tl("in orde", "fine")], ...(d.toon.doelwit.length ? [[tl("Gericht op", "Aimed at"), d.toon.doelwit.join(", ")]] : []), ...d.toon.scores.map(([k, v]) => [k, `${Math.round(v * 100)} %`])]));
  if (d.gezichten != null) { voeg("", tabel([[tl("Gezichten", "Faces"), d.gezichten || tl("geen gevonden; de foto gaat ongewijzigd door", "none found; the photo passes through unchanged")]])); if (d.bewerktBeeld) { u.beeldUrl ??= URL.createObjectURL(d.bewerktBeeld); const im = document.createElement("img"); im.src = u.beeldUrl; im.className = "kaartbeeld"; const a = document.createElement("a"); a.href = u.beeldUrl; a.download = "gezichten-vervaagd.jpg"; a.textContent = tl("Bewerkte foto opslaan", "Save edited photo"); a.className = "small"; const w = document.createElement("div"); w.append(im, a); voeg(tl("Bewerkte foto", "Edited photo"), w); } }
  if (d.onderwerpen) voeg(tl("Onderwerpen", "Topics"), tabel(d.onderwerpen.map((t) => [t.name, `${Math.round(t.score * 100)} %`])));
  if (d.pgg) voeg(`${tl("Persoonsgegevens", "Personal data")} (${d.pgg.length})`, tabel((open ? d.pgg : d.pgg.slice(0, 5)).map((x) => [x.label, x.placeholder ?? x.original ?? ""]).concat(!open && d.pgg.length > 5 ? [["…", tl(`en nog ${d.pgg.length - 5}`, `and ${d.pgg.length - 5} more`)]] : [])));
  if (d.tags) voeg(tl("Trefwoorden", "Keywords"), tabel([["", d.tags.join(", ")]]));
  if (d.sprekers) voeg(tl("Sprekers", "Speakers"), tabel([[tl("Aantal", "Count"), d.sprekerAantal], [tl("Beurten", "Turns"), d.sprekers.length]]));
  if (d.nsfw != null) voeg(tl("Geschikt om te delen?", "Fit to share?"), tabel([[tl("Oordeel", "Verdict"), d.nsfw ? tl("liever niet", "better not") : tl("ja", "yes")], ["Score", `${Math.round(d.nsfwScore * 100)} %`]]));
  if (d.zekerheid != null && d.zekerheid < 70) { const w = document.createElement("p"); w.className = "let-op"; w.textContent = tl(`Let op: de herkenning is onzeker (${d.zekerheid} %). Fotografeer recht van boven, met het stuk beeldvullend en scherp, bij gelijkmatig licht.`, `Note: the recognition is uncertain (${d.zekerheid} %). Photograph straight from above, with the document filling the frame and sharp, in even light.`); voeg("", w); }
  if (d.passages) { voeg(tl(`Gevonden passages, beste eerst · ${d.zoekmodel}`, `Passages found, best first · ${d.zoekmodel}`), tabel(d.passages.map((x, j) => [tl(`[${j + 1}] passage ${x.nr} van ${x.van} · ${Math.round(x.score * 100)} %`, `[${j + 1}] passage ${x.nr} of ${x.van} · ${Math.round(x.score * 100)} %`), open ? x.tekst : x.tekst.slice(0, 160).replace(/\s+\S*$/, "") + (x.tekst.length > 160 ? "…" : "")]))); }
  else if (d.tekst != null && m.out.includes("tekst")) tekstblok(d.tekst, tl(`${m.id === "redact" ? "Gemaskeerde tekst" : "Nieuwe tekst"}${d.delen > 1 ? ` · gemaakt in ${d.delen} delen` : ""}`, `${m.id === "redact" ? "Masked text" : "New text"}${d.delen > 1 ? ` · made in ${d.delen} parts` : ""}`));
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
  if (d.claude && PLAATSHOUDER.test(d.tekst ?? "")) { const w = document.createElement("div"); w.className = "kreeg"; w.textContent = tl("De namen staan hier nog als plaatshouder, zo kwam het verslag terug. De kraal Namen terugzetten vult ze in: bewaar het verslag vanaf die kaart.", "The names are still placeholders here; that is how the report came back. The Restore names bead fills them in: save the report from that card."); k.append(w); }
  if (d.teruggezet != null) { const w = document.createElement("div"); w.className = "kreeg"; w.textContent = tl(`${d.teruggezet} plaatshouders weer ingevuld, op dit toestel.${d.nietTerug ? ` ${d.nietTerug} plaatshouders staan er nog: die kwamen niet uit de maskering.` : ""}`, `${d.teruggezet} placeholders filled in again, on this device.${d.nietTerug ? ` ${d.nietTerug} placeholders remain: they did not come from the masking.` : ""}`); k.append(w); }
  if (d.uitgesneden || d.weggelaten) { const w = document.createElement("div"); w.className = "kreeg"; w.textContent = [d.uitgesneden ? tl("Alleen het tekstblok gelezen; wat eromheen stond is weggelaten.", "Only the text block was read; what was around it has been left out.") : "", d.weggelaten ? tl(`${d.weggelaten} losse tekens aan de rand weggelaten.`, `${d.weggelaten} stray characters at the edge left out.`) : ""].filter(Boolean).join(" "); k.append(w); }
  if (open && d.ruw && (d.uitgesneden || d.weggelaten)) { const det = document.createElement("details"); det.innerHTML = tl(`<summary>Wat de OCR op de hele foto las</summary>`, `<summary>What OCR read on the whole photo</summary>`); const p = document.createElement("div"); p.className = "tekstblok"; p.innerHTML = md(d.ruw); det.append(p); voeg("", det); }
  if (open && d.origineel) { const det = document.createElement("details"); det.innerHTML = tl(`<summary>Wat deze kraal binnenkreeg</summary>`, `<summary>What this bead received</summary>`); const p = document.createElement("div"); p.className = "tekstblok"; p.innerHTML = md(d.origineel); det.append(p); voeg("", det); }
  if (open && i > 0 && !bezig) { const b = document.createElement("button"); b.className = "meer"; b.textContent = tl("Opnieuw vanaf deze stap", "Again from this step"); b.title = tl("De stappen hiervoor blijven staan; handig na het aanpassen van het sjabloon of de context", "The steps before this one stay; handy after changing the template or the context"); b.onclick = (e) => { e.stopPropagation(); draai(i); }; voeg("", b); }
  if (u.door) { const p = document.createElement("div"); p.className = "door" + (u.nieuw ? " nieuw" : ""); p.textContent = tl(`Geeft door: ${u.door}${u.labels?.length ? ` · labels: ${u.labels.join(", ")}` : ""}`, `Passes on: ${u.door}${u.labels?.length ? ` · labels: ${u.labels.join(", ")}` : ""}`); k.append(p); }
  return k;
}
/** Eén kraal uitklappen (of met null alles weer inklappen). */
function toonUitkomst(i) {
  if (i != null && !uitkomsten[i]) return;
  gekozenKraal = i;
  document.querySelectorAll(".bead").forEach((b, j) => b.classList.toggle("gekozen", j === i));
  document.querySelectorAll(".cel").forEach((c) => c.classList.toggle("gekozen", Number(c.dataset.i) === i));
  tekenLogboek(i);
}

const basisnaam = () => (invoer.file?.name ?? "tekst").replace(/\.[^.]+$/, "");
/** Verslag van de hele ketting als lichte markdown; vult optioneel een ZIP met de losse delen. */
function verslagMd(zip = null, kort = false) {
  const basis = basisnaam();
  // Eerlijk over wat het toestel verlaat: een kraal uit "Buiten het toestel" is een eigen keuze en gaat wél naar internet.
  const buiten = alleIds().filter((k) => byId[k].extern).map((k) => byId[k].naam);
  const waar = buiten.length ? tl(`op dit toestel, behalve ${buiten.length} zelf gekozen ${buiten.length === 1 ? "kraal die" : "kralen die"} tekst naar internet ${buiten.length === 1 ? "stuurt" : "sturen"}: ${buiten.join(", ")}`, `on this device, except ${buiten.length} self-chosen ${buiten.length === 1 ? "bead that sends" : "beads that send"} text to the internet: ${buiten.join(", ")}`) : tl("alles op dit toestel", "everything on this device");
  const verslag = [`# ${tl("Ketting", "Chain")} — ${basis}`, "", `${new Date().toLocaleString(LOC)} · ${VERSION} · ${waar}`, "", tl(`Kralen: ${ketting.map((k) => byId[k].naam).join(" → ")}`, `Beads: ${ketting.map((k) => byId[k].naam).join(" → ")}`), ...zij.map((z, j) => tl(`Zijcel ⬡${j + 1}: ${byId[z.id].naam}, uit ${z.van.map(refNaam).join(" + ")}`, `Side cell ⬡${j + 1}: ${byId[z.id].naam}, from ${z.van.map(refNaam).join(" + ")}`)), ""];
  uitkomsten.forEach((u, i) => {
    if (!u) return; const m = byId[u.id], d = u.pakket, nr = i < ketting.length ? String(i + 1).padStart(2, "0") : `z${i - ketting.length + 1}`;
    verslag.push(`## ${nr} ${m.naam} — ${u.samenvatting}`, "");
    if (u.kreeg) verslag.push(tl(`Kreeg: ${u.kreeg}`, `Received: ${u.kreeg}`), "");
    if (d.tekst != null && m.out.includes("tekst")) { zip?.file(`${nr}-${m.id}.md`, d.tekst); verslag.push(kort && d.tekst.length > 1500 ? d.tekst.slice(0, 1500) + "…" : d.tekst, ""); }
    if (d.beoordeling) { zip?.file(`${nr}-${m.id}.md`, d.beoordeling); verslag.push(d.beoordeling, ""); }
    if (d.pgg?.length) verslag.push(tl("| Persoonsgegeven | Vervangen door |", "| Personal data | Replaced by |"), "|---|---|", ...d.pgg.map((x) => `| ${x.label} | ${x.placeholder ?? ""} |`), "");
    if (d.passages?.length) verslag.push(tl(`Vraag: ${eindpakket?.vraag ?? invoer.vraag}`, `Question: ${eindpakket?.vraag ?? invoer.vraag}`), "");
    if (d.onderwerpen?.length) verslag.push(tl("| Onderwerp | Score |", "| Topic | Score |"), "|---|---|", ...d.onderwerpen.map((t) => `| ${t.name} | ${Math.round(t.score * 100)} % |`), "");
    if (d.taal) verslag.push(`${tl("Taal", "Language")}: ${d.taal}`, "");
    if (d.spraak) zip?.file(`${nr}-${m.id}.wav`, d.spraak);
    if (u.door) verslag.push(`${tl("Geeft door", "Passes on")}: ${u.door}`, "");
    const rest = Object.fromEntries(Object.entries(d).filter(([k]) => !["tekst", "spraak", "audio", "origineel", "beoordeling"].includes(k)));
    if (zip && Object.keys(rest).length) zip.file(`${nr}-${m.id}.json`, JSON.stringify(rest, null, 2));
  });
  return verslag.join("\n");
}
let gekozenKraal = null;
const PLAATSHOUDER = /\[[A-Z_]+_\d+\]/;
/** Voetregel van Word en PDF: eerlijk over wat het toestel uit is gegaan. */
const herkomst = (tot) => { const u = uitkomsten.slice(0, tot + 1).filter((x) => x?.ok && byId[x.id].extern).pop(); if (!u) return undefined; const gemaskeerd = uitkomsten.slice(0, uitkomsten.indexOf(u)).some((x) => x?.ok && x.id === "redact"); return tl(`verslag gemaakt door ${u.pakket.claude?.model ?? "Claude"} (Anthropic); daarvoor is ${gemaskeerd ? "de gemaskeerde tekst" : "de tekst, niet gemaskeerd,"} verstuurd`, `report made by ${u.pakket.claude?.model ?? "Claude"} (Anthropic); for this ${gemaskeerd ? "the masked text was" : "the text was sent unmasked"}${gemaskeerd ? " sent" : ""}`); };
$("bewaar-kraal").onclick = () => {
  const i = gekozenKraal ?? uitkomsten.map((u, j) => (u?.ok ? j : -1)).filter((j) => j >= 0).pop(); const u = uitkomsten[i]; if (!u) return;
  const m = byId[u.id], d = u.pakket, tekst = d.beoordeling ?? d.tekst ?? "";
  const md = [`# ${m.naam} — ${basisnaam()}`, "", `${new Date().toLocaleString(LOC)} · ${u.samenvatting} · ${VERSION}`, "", tekst].join("\n");
  const later = uitkomsten.findIndex((x, j) => j > i && x?.ok && x.id === "terugzetten");
  bewaar($("fmt").value, md, `${basisnaam()}__${m.id}`, herkomst(i)).then(() => { if (PLAATSHOUDER.test(tekst) && later >= 0) setStatus(tl("Opgeslagen met plaatshouders. Voor de versie met namen: tik op de kaart Namen terugzetten en bewaar opnieuw.", "Saved with placeholders. For the version with names: tap the Restore names card and save again.")); }).catch((e) => setStatus(tl(`Opslaan mislukt: ${e.message}`, `Saving failed: ${e.message}`)));
};
$("bewaar-verslag").onclick = () => bewaar($("fmt").value, verslagMd(), `${basisnaam()}__ketting`, herkomst(uitkomsten.length - 1)).catch((e) => setStatus(tl(`Opslaan mislukt: ${e.message}`, `Saving failed: ${e.message}`)));

$("download").onclick = async () => {
  const zip = new JSZip(), basis = basisnaam();
  zip.file("verslag.md", verslagMd(zip, true));
  const blob = await zip.generateAsync({ type: "blob" }), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${basis}__ketting.zip`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
};
const deel = async (url, wat) => { if (navigator.share) await navigator.share({ title: receptVan()?.naam ?? tl("Ketting", "Chain"), url }).catch(() => {}); else { await navigator.clipboard.writeText(url); setStatus(tl(`${wat} gekopieerd.`, `${wat} copied.`)); } };
$("deel").onclick = () => deel(link(true), tl("Gebruikerslink", "User link"));
$("deel-studio").onclick = () => deel(link(false), tl("Studiolink", "Studio link"));
$("wis").onclick = () => { ketting = []; zij = []; aftak = koppel = null; uitkomsten = []; eindpakket = null; tekenKetting(); tekenLogboek(); bewaarHash(); };

// --- Spoor: liet de pagina het de vorige keer afweten? ------------------------------------------
(async () => {
  // Eerst: herlaadde de pagina zelf om geheugen vrij te maken? Dan de tussenstand terugzetten en verdergaan.
  const verder = await haalVervolg().catch(() => null);
  if (verder) {
    ketting = verder.ketting.filter((k) => byId[k]); zij = (verder.zij ?? []).filter((z) => byId[z.id]); invoer = { file: verder.invoer.file ?? null, tekst: verder.invoer.tekst ?? "", vraag: verder.invoer.vraag ?? "" };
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
/** Een bewaarde sessie terugzetten: ketting, invoer, alle stappen en het resultaat. */
async function openSessie(id) {
  if (bezig) return; const s = await haalSessie(id); if (!s) return;
  ketting = s.ketting.filter((k) => byId[k]); zij = (s.zij ?? []).filter((z) => byId[z.id]); aftak = koppel = null; invoer = { file: s.invoer.file ?? null, tekst: s.invoer.tekst ?? "", vraag: s.invoer.vraag ?? "" };
  $("tekst").value = invoer.tekst; $("vraag").value = invoer.vraag;
  const a = $("preview-audio"), img = $("preview-beeld"); a.style.display = img.style.display = "none";
  if (invoer.file && soort(invoer.file) === "audio") { a.src = URL.createObjectURL(invoer.file); a.style.display = ""; }
  if (invoer.file && soort(invoer.file) === "beeld") { img.src = URL.createObjectURL(invoer.file); img.style.display = ""; }
  $("invoer-info").textContent = tl(`sessie van ${dag(s.datum)}${invoer.file ? ` · ${invoer.file.name}` : s.invoer.nietBewaard ? " · opname niet bewaard" : ""}`, `session of ${dag(s.datum)}${invoer.file ? ` · ${invoer.file.name}` : s.invoer.nietBewaard ? " · recording not kept" : ""}`);
  uitkomsten = s.uitkomsten.map((u) => u && { ...u }); eindpakket = s.eindpakket; gekozenKraal = null;
  history.replaceState(null, "", `#k=${ketting.join(",")}${zijHash()}${gebruik ? "&u=1" : ""}`); zetModus();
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
$("zuinig").checked = geheugen.zuinig; $("zuinig").onchange = (e) => zetZuinig(e.target.checked);
// --- Instellingen --------------------------------------------------------------------------
$("llm").value = llmInstelling.maat; $("llm").onchange = (e) => kiesLlm(e.target.value); llmInstelling.luister = (m) => { $("llm").value = m; };
$("llm-info").textContent = `(${Object.entries(LLM_KEUZE).map(([k, v]) => `${k}: ${v.replace("-q4f16_1-MLC", "")}`).join(", ")}; ${navigator.gpu ? tl("WebGPU beschikbaar; klein is de standaard, normaal vraagt veel grafisch geheugen", "WebGPU available; small is the default, normal needs a lot of graphics memory") : tl("geen WebGPU: taalmodel werkt hier niet", "no WebGPU: the language model does not work here")})`;

// --- Start ------------------------------------------------------------------------------------
$("rt").textContent = tl(`${VERSION} · ${navigator.gpu ? "WebGPU beschikbaar" : "WASM (CPU)"}`, `${VERSION} · ${navigator.gpu ? "WebGPU available" : "WASM (CPU)"}`);
tekenVoorraad(); tekenVerhalen(); laadHash(); zetModus(); tekenKetting(); tekenLogboek();
window.addEventListener("hashchange", () => { uitkomsten = []; eindpakket = null; laadHash(); zetModus(); tekenKetting(); tekenLogboek(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {});

// Taal wisselen: de kralen krijgen hun namen bij het laden, dus herladen (de ketting staat in de adresbalk).
addEventListener("taal", () => { if (!bezig) location.reload(); });
