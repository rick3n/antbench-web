// Instellingen per werkbij: lezen, schoonmaken en in een link zetten. Zuivere functies, los te testen (test/opties.test.mjs).
// Wélke instellingen een bij heeft staat in bijopties.js; hier alleen hoe ermee wordt omgegaan.
//
// Een schema is een lijst velden { k, soort, naam, uitleg?, standaard?, … }:
//   keuze  { waarden: [[waarde, naam], …] }   waarde "" betekent: volg de algemene instelling (of de standaard)
//   getal  { min, max, stap, eenheid? }
//   tekst  { max, regels? }
//   vink
//   meer   { waarden }                         een lijst; leeg mag en betekent dan echt "geen"
// Bewaard wordt alleen wat afwijkt van de standaard: een korf zonder instellingen blijft precies dezelfde link.

/** Eén waarde volgens het schema, of undefined als hij niet deugt. Links en korfbestanden komen van anderen. */
function deugt(veld, v) {
  switch (veld.soort) {
    case "keuze": return veld.waarden.some(([w]) => w === v) ? v : undefined;
    case "getal": { if (v === "" || v == null || typeof v === "boolean") return undefined; const n = Number(v); return Number.isFinite(n) ? Math.min(veld.max, Math.max(veld.min, n)) : undefined; }
    case "tekst": return typeof v === "string" && v.trim() ? v.slice(0, veld.max) : undefined;
    case "vink": return typeof v === "boolean" ? v : undefined;
    case "meer": return Array.isArray(v) ? veld.waarden.map(([w]) => w).filter((w) => v.includes(w)) : undefined;
    default: return undefined;
  }
}
const zelfde = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x) => b.includes(x)) : a === b);

/** Alleen bekende velden met een geldige waarde die afwijkt van de standaard; null als er niets overblijft. */
export function schoneOpties(schema, ruw) {
  if (!schema?.length || !ruw || typeof ruw !== "object" || Array.isArray(ruw)) return null;
  const uit = {};
  for (const veld of schema) {
    if (!Object.hasOwn(ruw, veld.k)) continue;
    const v = deugt(veld, ruw[veld.k]);
    if (v === undefined || v === "" || zelfde(v, veld.standaard)) continue;
    uit[veld.k] = v;
  }
  return Object.keys(uit).length ? uit : null;
}
/** Wat een bij bij het draaien krijgt: zijn eigen waarden, aangevuld met de standaard. */
export function metStandaard(schema, eigen) {
  const uit = {};
  for (const veld of schema ?? []) { const v = eigen?.[veld.k] ?? veld.standaard; if (v !== undefined && v !== "") uit[veld.k] = v; }
  return uit;
}
/** De afwijkende instellingen leesbaar, voor op de kaart en in het verslag: ["Aantal: 8", …]. */
export function beschrijfOpties(schema, eigen) {
  return (schema ?? []).filter((v) => eigen && Object.hasOwn(eigen, v.k)).map((veld) => {
    const v = eigen[veld.k], naam = (w) => veld.waarden.find(([x]) => x === w)?.[1] ?? w;
    const t = veld.soort === "keuze" ? naam(v) : veld.soort === "meer" ? v.map(naam).join(", ") || "–" : veld.soort === "vink" ? (v ? "✓" : "✕")
      : veld.soort === "getal" ? `${v}${veld.eenheid ? ` ${veld.eenheid}` : ""}` : v.replace(/\s+/g, " ").trim();
    return `${veld.naam}: ${t.length > 80 ? `${t.slice(0, 80).trimEnd()}…` : t}`;
  });
}

/** Vaste verbeteringen: één per regel, "fout = goed". */
export function leesVervangingen(tekst) {
  return (tekst ?? "").split("\n").map((r) => { const i = r.indexOf("="); return i < 0 ? null : [r.slice(0, i).trim(), r.slice(i + 1).trim()]; }).filter((x) => x?.[0]);
}
const veilig = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Hele woorden vervangen, ongeacht hoofdletters; de langste eerst. In één keer, zodat een vervanging niet nog eens wordt vervangen. */
export function vervangTekst(tekst, paren) {
  if (!paren.length || !tekst) return tekst;
  const lijst = [...paren].sort((a, b) => b[0].length - a[0].length), naar = new Map([...lijst].reverse().map(([a, b]) => [a.toLowerCase(), b]));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${lijst.map(([a]) => veilig(a).replace(/\s+/g, "\\s+")).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return tekst.replace(re, (m) => naar.get(m.toLowerCase().replace(/\s+/g, " ")) ?? m);
}
/** Hetzelfde op woorden met tijd. Een verbetering van meer woorden wordt één item, van het eerste begin tot het laatste eind. */
export function vervangWoorden(woorden, paren) {
  if (!paren.length || !woorden?.length) return woorden;
  const kaal = (t) => t.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const lijst = paren.map(([a, b]) => [a.split(/\s+/).map(kaal).filter(Boolean), b]).filter(([a]) => a.length).sort((a, b) => b[0].length - a[0].length);
  const uit = [];
  for (let i = 0; i < woorden.length;) {
    const raak = lijst.find(([a]) => a.every((x, j) => woorden[i + j] && kaal(woorden[i + j].text) === x));
    if (!raak) { uit.push(woorden[i++]); continue; }
    const eerste = woorden[i], laatste = woorden[i + raak[0].length - 1]; i += raak[0].length;
    const voor = /^[^\p{L}\p{N}]*/u.exec(eerste.text)[0], na = /[^\p{L}\p{N}]*$/u.exec(laatste.text)[0];
    if (raak[1] || voor || na) uit.push({ ...eerste, end: laatste.end, text: `${voor}${raak[1]}${na}` });
  }
  return uit;
}
