// Draaien met: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sorteer, geplaatst } from "../src/nieuwsvolgorde.js";

const L = [
  { id: "oud-zonder", date: "2026-12-12" },
  { id: "laat-geplaatst", date: "2026-12-10", added: "2026-12-14" },
  { id: "maand", date: "2026-11" },
  { id: "zelfde-dag", date: "2026-12-13", added: "2026-12-14" },
];
const ids = (l) => l.map((b) => b.id);

test("standaard: laatst geplaatst op Hummingbees eerst, daarbinnen op brondatum", () => {
  assert.deepEqual(ids(sorteer(L)), ["zelfde-dag", "laat-geplaatst", "oud-zonder", "maand"]);
});
test("op brondatum", () => {
  assert.deepEqual(ids(sorteer(L, "bron")), ["zelfde-dag", "oud-zonder", "laat-geplaatst", "maand"]);
});
test("zonder geldige added geldt de brondatum; de invoer blijft ongemoeid", () => {
  assert.equal(geplaatst({ date: "2026-11", added: "gisteren" }), "2026-11");
  const voor = ids(L); sorteer(L, "bron"); assert.deepEqual(ids(L), voor);
});
