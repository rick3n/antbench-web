// Nieuws en onderzoek over kleine modellen. De berichten staan in /nieuws/items.json (dagelijks vervangen,
// los van de bouw van de site) en de stand in /nieuws/status.json. Dezelfde lijst voedt het blokje op de startpagina.
import "./start.css";
import "./nieuws.css";
import { taal, tl } from "./i18n.js";
import { sorteer, geplaatst } from "./nieuwsvolgorde.js";

const MAANDEN = { nl: ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"], en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };
/** "2026-12-10" → "10 december 2026"; "2026-11" → "november 2026". */
export function datum(d) {
  const [j, m, dag] = String(d).split("-").map(Number), naam = MAANDEN[taal]?.[m - 1];
  if (!j || !naam) return String(d);
  return dag ? (taal === "en" ? `${dag} ${naam} ${j}` : `${dag} ${naam} ${j}`) : `${naam} ${j}`;
}
// "hummingbees": wat de site zelf heeft veranderd of overgenomen.
const SOORTEN = ["nieuws", "onderzoek", "hummingbees"];
const tekst = (v) => (typeof v === "string" ? v : v?.[taal] ?? v?.nl ?? "");
const veilig = (u) => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : null; } catch { return null; } };

/** Alleen berichten die compleet zijn en een https-bron hebben; laatst geplaatst op Hummingbees eerst. */
export async function haalBerichten() {
  const r = await fetch("/nieuws/items.json", { cache: "no-cache" });
  if (!r.ok) throw new Error(`items.json ${r.status}`);
  const lijst = await r.json();
  const geldig = (Array.isArray(lijst) ? lijst : []).filter((b) => b && tekst(b.title) && veilig(b.url) && /^\d{4}-\d{2}(-\d{2})?$/.test(b.date ?? "") && SOORTEN.includes(b.kind));
  return sorteer(geldig);
}

export function kaart(b, { kort = false } = {}) {
  const el = document.createElement("article"); el.className = `bericht ${b.kind}`;
  const kop = document.createElement("p"); kop.className = "bericht-kop";
  const soort = document.createElement("span"); soort.className = "soort"; soort.textContent = b.kind === "onderzoek" ? tl("Onderzoek", "Research") : b.kind === "hummingbees" ? "Hummingbees" : tl("Nieuws", "News");
  // Later geplaatst dan de bron verscheen: zeg het erbij, anders lijkt een oud bericht bovenaan een fout.
  const later = !kort && geplaatst(b) !== b.date ? tl(` · geplaatst ${datum(b.added)}`, ` · posted ${datum(b.added)}`) : "";
  kop.append(soort, ` ${datum(b.date)}${b.source ? " · " + b.source : ""}${later}`);
  const h = document.createElement("h3"), a = document.createElement("a"); a.href = veilig(b.url); a.rel = "noopener"; a.textContent = tekst(b.title); h.append(a);
  el.append(kop, h);
  // Een bericht van elders dat de site inmiddels heeft overgenomen, krijgt dat erbij (veld "hummingbees").
  const over = b.hummingbees && tekst(b.hummingbees);
  if (over && kort) { const m = document.createElement("p"); m.className = "overgenomen kort"; m.textContent = tl("✓ in Hummingbees", "✓ in Hummingbees"); el.append(m); }
  if (!kort) {
    if (over) {
      const m = document.createElement("p"); m.className = "overgenomen"; const l = document.createElement("b");
      const sinds = typeof b.hummingbees.since === "string" && /^[\d.]{3,12}$/.test(b.hummingbees.since) ? b.hummingbees.since : "";
      l.textContent = sinds ? tl(`✓ In Hummingbees sinds ${sinds}: `, `✓ In Hummingbees since ${sinds}: `) : tl("✓ In Hummingbees: ", "✓ In Hummingbees: "); m.append(l, over); el.append(m);
    }
    const s = document.createElement("p"); s.textContent = tekst(b.summary); el.append(s);
    if (tekst(b.korf)) { const k = document.createElement("p"); k.className = "voor-korf"; const l = document.createElement("b"); l.textContent = tl("Voor de korf: ", "For the hive: "); k.append(l, tekst(b.korf)); el.append(k); }
    const bron = document.createElement("p"); bron.className = "klein"; const ba = document.createElement("a"); ba.href = veilig(b.url); ba.rel = "noopener"; ba.textContent = b.kind === "hummingbees" ? tl("Bekijk het op de site →", "See it on the site →") : tl("Lees de bron →", "Read the source →"); bron.append(ba); el.append(bron);
  }
  return el;
}

const lijstEl = document.getElementById("nieuwslijst");
if (lijstEl) {
  let berichten = [], soort = "", volgorde = "geplaatst";
  const kies = document.getElementById("nieuws-volgorde");
  const teken = () => {
    const toon = sorteer(berichten.filter((b) => !soort || b.kind === soort), volgorde);
    lijstEl.replaceChildren(...toon.map((b) => kaart(b)));
    if (!toon.length) { const p = document.createElement("p"); p.className = "sub"; p.textContent = tl("Nog geen berichten.", "No items yet."); lijstEl.append(p); }
  };
  for (const knop of document.querySelectorAll(".filter button")) knop.onclick = () => {
    soort = knop.dataset.soort; for (const k of document.querySelectorAll(".filter button")) k.setAttribute("aria-pressed", String(k === knop)); teken();
  };
  // <option> kan geen blokken per taal bevatten; de tekst staat in data-nl en data-en.
  const keuzes = () => { for (const o of kies?.options ?? []) o.textContent = o.dataset[taal] ?? o.dataset.nl; };
  keuzes(); addEventListener("taal", keuzes);
  if (kies) kies.onchange = () => { volgorde = kies.value === "bron" ? "bron" : "geplaatst"; teken(); };
  const stand = document.getElementById("nieuws-stand");
  haalBerichten().then((b) => { berichten = b; teken(); }).catch(() => { stand.textContent = tl("De berichten zijn nu niet op te halen.", "The items cannot be loaded right now."); });
  const toonStand = () => fetch("/nieuws/status.json", { cache: "no-cache" }).then((r) => r.json()).then((s) => {
    if (!s?.at) return; const d = new Date(s.at);
    stand.textContent = tl(`Bijgewerkt op ${d.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}`, `Updated on ${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`) + (s.ok === false ? tl(" · de laatste ronde is mislukt", " · the last round failed") : "");
  }).catch(() => {});
  toonStand(); addEventListener("taal", () => { teken(); toonStand(); });
}
