import test from "node:test";
import assert from "node:assert/strict";
import { maakOpname, uitgepakt, transcribeer } from "../src/opname.js";

const blob = { naam: "opname.m4a" };
const teller = () => { const f = async () => { f.keer++; return { samples: new Float32Array(3), sampleRate: 48000, duration: 7 }; }; f.keer = 0; return f; };

test("Voz krijgt het bestand zelf; er wordt niets uitgepakt", async () => {
  const d = teller(), a = await maakOpname(blob, d, async () => 7), kreeg = [];
  await transcribeer(a, async (x) => { kreeg.push(x); return {}; });
  await transcribeer(a, async (x) => { kreeg.push(x); return {}; });
  assert.deepEqual(kreeg, [blob, blob]); assert.equal(d.keer, 0); assert.equal(a.duration, 7);
});
test("een ander model pakt één keer uit, daarna gebruikt Voz die samples", async () => {
  const d = teller(), a = await maakOpname(blob, d, async () => 7);
  await uitgepakt(a); await uitgepakt(a);
  await transcribeer(a, async (x) => assert.equal(x, a));
  assert.equal(d.keer, 1);
});
test("zonder duur in de kop meteen uitpakken", async () => {
  const d = teller(), a = await maakOpname(blob, d, async () => null);
  assert.equal(d.keer, 1); assert.equal(a.duration, 7);
});
test("lukt in stukjes lezen niet, dan alsnog uitpakken", async () => {
  const d = teller(), a = await maakOpname(blob, d, async () => 7);
  const r = await transcribeer(a, async (x) => { if (x === blob) throw new Error("unsupported codec"); return "ok"; });
  assert.equal(r, "ok"); assert.equal(d.keer, 1);
});
test("na een geheugenfout niet uitpakken", async () => {
  const d = teller(), a = await maakOpname(blob, d, async () => 7);
  await assert.rejects(transcribeer(a, async () => { throw new RangeError("Out of memory"); }), /Out of memory/);
  assert.equal(d.keer, 0);
});
