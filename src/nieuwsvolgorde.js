// Volgorde van de nieuwsberichten. "added" is de dag waarop een bericht op Hummingbees is gezet; "date" de
// datum van de bron. Oudere berichten hebben geen "added": daar geldt de brondatum.
const DAG = /^\d{4}-\d{2}-\d{2}$/;
/** De dag van plaatsing op Hummingbees, of anders de brondatum. */
export const geplaatst = (b) => (DAG.test(b?.added ?? "") ? b.added : b?.date ?? "");
const af = (x, y) => (x < y ? 1 : x > y ? -1 : 0);
/** Nieuwe lijst, nieuwste eerst. op = "geplaatst" (standaard) of "bron". */
export function sorteer(lijst, op = "geplaatst") {
  return [...lijst].sort(op === "bron"
    ? (a, b) => af(a.date, b.date) || af(geplaatst(a), geplaatst(b))
    : (a, b) => af(geplaatst(a), geplaatst(b)) || af(a.date, b.date));
}
