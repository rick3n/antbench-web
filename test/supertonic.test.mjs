// Draaien met: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { voorbereid, stukjes } from "../src/ketting/supertonic.js";

test("tekst krijgt taaltags, een slotpunt en geen opmaaktekens", () => {
  assert.equal(voorbereid("**Besluit** — de raad   stemt in"), "<nl>Besluit - de raad stemt in.</nl>");
  assert.equal(voorbereid("Klaar?"), "<nl>Klaar?</nl>");
});

test("stukjes van hooguit 300 tekens, niet knippen na een afkorting", () => {
  const zin = "Dit is een zin van gemiddelde lengte voor de proef. ";
  const d = stukjes(zin.repeat(20));
  assert.ok(d.length > 1 && d.every((x) => x.length <= 300));
  assert.deepEqual(stukjes("Mevr. Bakker belt dhr. De Vries. Daarna stopt het."), ["Mevr. Bakker belt dhr. De Vries. Daarna stopt het."]);
  assert.deepEqual(stukjes("Eerste alinea.\n\nTweede alinea."), ["Eerste alinea.", "Tweede alinea."]);
});
