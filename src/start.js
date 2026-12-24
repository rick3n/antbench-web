// Voorpagina: uitleg, de twee ingangen (AntBench en Studio) en de korven om meteen te gebruiken.
// De voorbeelden staan vast; eigen korven komen uit een korfbestand van de studio (Bewaar korf)
// en staan alleen in deze browser (localStorage).
import "./start.css";
import { tl } from "./i18n.js";
import { hashVanData } from "./korfdeel.js";
import { haalBerichten, kaart as nieuwskaart } from "./nieuws.js";

const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
document.getElementById("versie").textContent = `Hummingbees v${VERSION}`;
for (const el of document.querySelectorAll(".da-versie")) el.textContent = typeof __DA_VERSION__ === "string" ? __DA_VERSION__ : "";

// Voorbeelden: verhalen die de studio al kent (#r=…), elk met wat erin gaat en wat eruit komt.
const VOORBEELDEN = [
  { r: "scan-voorlezen", icoon: "🔊", naam: ["Scan voorlezen", "Read a scan aloud"], wat: ["Foto van een brief of pagina erin; de tekst wordt gelezen en voorgelezen. Snel, en het best met een scherpe foto.", "Photo of a letter or page in; the text is read and read aloud. Quick, and best with a sharp photo."] },
  { r: "notulen", icoon: "🎙️", naam: ["Overleg → notulen", "Meeting → minutes"], wat: ["Opname erin; transcript per spreker, onderwerpen, namen gemaskeerd en actiepunten eruit.", "Recording in; transcript per speaker, topics, names masked and action items out."] },
  { r: "brief", icoon: "📄", naam: ["Gescande brief", "Scanned letter"], wat: ["Foto van een brief erin; gelezen tekst, gemaskeerd, samengevat en in eenvoudige taal eruit.", "Photo of a letter in; text read, masked, summarised and in plain language out."] },
  { r: "woo", icoon: "🔒", naam: ["Woo-stuk lakken", "Redact an FOI document"], wat: ["Tekst erin; persoonsgegevens en eigen labels gemarkeerd om te lakken.", "Text in; personal data and your own labels marked for redaction."] },
  { r: "burgerbrief", icoon: "✉️", naam: ["Burgerbrief in B1", "Letter in plain language"], wat: ["Tekst erin; herschreven in eenvoudige taal, vertaald en voorgelezen.", "Text in; rewritten in plain language, translated and read aloud."] },
];

const SLEUTEL = "hummingbees-korven";
const lees = () => { try { const v = JSON.parse(localStorage.getItem(SLEUTEL) ?? "[]"); return Array.isArray(v) ? v.filter((k) => typeof k?.naam === "string" && typeof k?.hash === "string") : []; } catch { return []; } };
const bewaar = (lijst) => { try { localStorage.setItem(SLEUTEL, JSON.stringify(lijst)); return true; } catch { return false; } };
const melding = (tekst) => { document.getElementById("korf-melding").textContent = tekst; };

function kaart({ href, icoon, naam, wat, weg }) {
  const el = document.createElement("div"); el.className = "korfkaart-start";
  const a = document.createElement("a"); a.href = href; a.className = "korf-open";
  const hex = document.createElement("span"); hex.className = "hex"; hex.textContent = icoon;
  const t = document.createElement("span"); t.className = "tekst";
  const b = document.createElement("b"); b.textContent = naam; const s = document.createElement("span"); s.textContent = wat;
  t.append(b, s); a.append(hex, t); el.append(a);
  if (weg) {
    const x = document.createElement("button"); x.type = "button"; x.className = "weg"; x.textContent = "✕";
    x.title = tl("Van de startpagina halen", "Remove from the home page"); x.setAttribute("aria-label", `${x.title}: ${naam}`); x.onclick = weg; el.append(x);
  }
  return el;
}

function teken() {
  const lijst = document.getElementById("korflijst"), eigen = lees(), en = tl(0, 1);
  lijst.replaceChildren(
    ...VOORBEELDEN.map((v) => kaart({ href: `/ketting/#r=${v.r}&u=1`, icoon: v.icoon, naam: v.naam[en], wat: v.wat[en] })),
    ...eigen.map((k, i) => kaart({
      href: `/ketting/#korf=${k.hash}&n=${encodeURIComponent(k.naam)}&u=1`, icoon: "⬡", naam: k.naam,
      wat: tl(`Eigen korf · ${k.bijen} ${k.bijen === 1 ? "bij" : "bijen"}`, `Your hive · ${k.bijen} ${k.bijen === 1 ? "bee" : "bees"}`),
      weg: () => { bewaar(lees().filter((_, j) => j !== i)); melding(tl(`"${k.naam}" is van de startpagina gehaald.`, `"${k.naam}" was removed from the home page.`)); teken(); },
    })),
  );
  const erbij = document.createElement("button"); erbij.type = "button"; erbij.className = "korfkaart-start erbij";
  erbij.innerHTML = `<span class="hex">＋</span><span class="tekst"><b></b><span></span></span>`;
  erbij.querySelector("b").textContent = tl("Eigen korf toevoegen", "Add your own hive");
  erbij.querySelector(".tekst span").textContent = tl("Kies een korfbestand (.korf.json) dat je in de studio hebt bewaard.", "Choose a hive file (.korf.json) you saved in the studio.");
  erbij.onclick = () => document.getElementById("korf-kies").click();
  lijst.append(erbij);
}

document.getElementById("korf-kies").onchange = async (e) => {
  const bestanden = [...e.target.files]; e.target.value = "";
  const lijst = lees(), goed = [], fout = [];
  for (const f of bestanden) {
    try {
      const d = JSON.parse(await f.text());
      if (d?.soort !== "hummingbees-korf" || !Array.isArray(d.korf) || !d.korf.length) throw new Error("geen korf");
      // alleen wat in een link past: een id van letters, cijfers en streepjes, en bronnen als "in" of cN
      const korf = d.korf.filter((x) => /^[\w-]+$/.test(x?.id ?? "")).map((x) => ({ ...x, van: (Array.isArray(x.van) ? x.van : ["in"]).filter((v) => v === "in" || /^c\d+$/.test(v)) }));
      if (!korf.length) throw new Error("leeg");
      const hash = hashVanData(korf), naam = String(d.naam || f.name.replace(/\.korf\.json$|\.json$/i, "")).slice(0, 80);
      const bestaand = lijst.findIndex((k) => k.hash === hash);
      if (bestaand >= 0) lijst[bestaand].naam = naam; else lijst.push({ naam, hash, bijen: korf.length });
      goed.push(naam);
    } catch { fout.push(f.name); }
  }
  if (goed.length && !bewaar(lijst)) return melding(tl("Bewaren lukt niet in deze browser (opslag staat uit of is vol).", "Saving does not work in this browser (storage is off or full)."));
  melding([goed.length ? tl(`Toegevoegd: ${goed.join(", ")}.`, `Added: ${goed.join(", ")}.`) : "", fout.length ? tl(`Geen korfbestand: ${fout.join(", ")}.`, `Not a hive file: ${fout.join(", ")}.`) : ""].filter(Boolean).join(" "));
  teken();
};

teken();
addEventListener("taal", teken);

// Het nieuwste bericht van elke soort; lukt het ophalen niet, dan blijft het blok leeg en verdwijnt het.
{
  const doel = document.getElementById("laatste-nieuws");
  // van elke soort het nieuwste, zodat een dag met veel eigen berichten het nieuws van elders niet wegdrukt
  const toon = (lijst) => { const kies = ["nieuws", "onderzoek", "hummingbees"].map((k) => lijst.find((b) => b.kind === k)).filter(Boolean); doel.replaceChildren(...kies.map((b) => nieuwskaart(b, { kort: true }))); document.getElementById("nieuws").hidden = !lijst.length; };
  haalBerichten().then((lijst) => { toon(lijst); addEventListener("taal", () => toon(lijst)); }).catch(() => { document.getElementById("nieuws").hidden = true; });
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register(`/sw.js?ant=${__ANT_WEB_VERSION__}`).catch(() => {});
