// Kleine taalmodellen blijven soms hangen: dezelfde alinea komt vijf keer terug, met "---" ertussen
// (proef Rick, Phi-4 mini, 6 dec 2026). Herhalingen hier weghalen, zodat de volgende bij ze niet doorgeeft.
const kaal = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const woorden = (t) => new Set(kaal(t).split(" ").filter((w) => w.length > 2));
function lijktOp(a, b) {
  const x = kaal(a), y = kaal(b);
  if (!x || !y) return x === y;
  if (x === y || (x.length > 40 && (y.startsWith(x.slice(0, 80)) || x.startsWith(y.slice(0, 80))))) return true;
  const wa = woorden(a), wb = woorden(b); if (wa.size < 5 || wb.size < 5) return false;
  let samen = 0; for (const w of wa) if (wb.has(w)) samen++;
  return samen / Math.min(wa.size, wb.size) >= 0.85;
}
/** Alinea's (en scheidingslijnen) die al eerder in de tekst stonden, weghalen. Geeft de schone tekst en het aantal. */
export function herhalingWeg(tekst) {
  const alineas = tekst.split(/\n\s*(?:-{3,}|\*{3,}|_{3,})?\s*\n|\n-{3,}\n|^-{3,}\n|\n-{3,}$/).map((a) => a.replace(/^\s*-{3,}\s*$/gm, "").trim()).filter(Boolean);
  const uit = []; let weg = 0;
  const regels = new Set();
  for (const a of alineas) {
    if (uit.some((b) => lijktOp(a, b))) { weg++; continue; }
    // binnen een lijst: een regel die letterlijk al eerder stond, ook weg
    const r = a.split("\n").filter((l) => { const k = kaal(l); if (k.length < 12) return true; if (regels.has(k)) { weg++; return false; } regels.add(k); return true; });
    if (r.length) uit.push(r.join("\n"));
  }
  return { tekst: uit.join("\n\n"), weg };
}
