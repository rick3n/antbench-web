// Draaien met: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { schoneOpties, metStandaard, beschrijfOpties, leesVervangingen, vervangTekst, vervangWoorden } from "../src/ketting/opties.js";
import { hashVanData, dataVanHash, uitpakOpties } from "../src/korfdeel.js";

const schema = [
  { k: "model", soort: "keuze", naam: "Model", waarden: [["", "algemeen"], ["klein", "Klein"]], standaard: "" },
  { k: "aantal", soort: "getal", naam: "Aantal", min: 1, max: 12, standaard: 4 },
  { k: "drempel", soort: "getal", naam: "Drempel", min: 1, max: 99, eenheid: "%" },
  { k: "context", soort: "tekst", naam: "Context", max: 10 },
  { k: "zeker", soort: "vink", naam: "Zeker", standaard: false },
  { k: "labels", soort: "meer", naam: "Labels", waarden: [["A", "a"], ["B", "b"]], standaard: ["A"] },
];

test("alleen geldige afwijkingen van de standaard blijven over", () => {
  assert.equal(schoneOpties(schema, { model: "", aantal: 4, context: "  ", zeker: false, labels: ["A"], drempel: "" }), null);
  assert.deepEqual(schoneOpties(schema, { model: "klein", aantal: "99", context: "0123456789abc", zeker: true, labels: ["B", "X"], vreemd: 1 }),
    { model: "klein", aantal: 12, context: "0123456789", zeker: true, labels: ["B"] });
  assert.deepEqual(schoneOpties(schema, { labels: [] }), { labels: [] });
  assert.equal(schoneOpties(schema, { model: "gehackt", aantal: "x", zeker: "ja", context: { a: 1 }, labels: "A" }), null);
  for (const x of [null, [], "x", 3]) assert.equal(schoneOpties(schema, x), null);
  assert.equal(schoneOpties(undefined, { a: 1 }), null);
});
test("een bij krijgt zijn eigen waarden, aangevuld met de standaard", () => {
  assert.deepEqual(metStandaard(schema, { aantal: 7 }), { aantal: 7, zeker: false, labels: ["A"] });
  assert.deepEqual(metStandaard(undefined, null), {});
});
test("leesbare beschrijving", () => assert.deepEqual(beschrijfOpties(schema, { model: "klein", drempel: 30, zeker: true, labels: ["B"] }), ["Model: Klein", "Drempel: 30 %", "Zeker: ✓", "Labels: b"]));

test("instellingen overleven de link, met accenten, komma's en punten", () => {
  const korf = [{ id: "b1", r: 0, c: 0, van: ["in"], auto: true, opties: { context: "Café, fase 2. Vóór één = €5 + meer?" } }, { id: "zoeken", r: 1, c: 0, van: ["in", "c0"], auto: false, opties: { aantal: 7 } }, { id: "ocr", r: 2, c: 0, van: ["c1"], auto: false }];
  const hash = hashVanData(korf);
  assert.match(hash, /^[\w.,+-]+$/);
  assert.deepEqual(dataVanHash(new URLSearchParams(`korf=${hash}`).get("korf")).map((x) => x.opties), [korf[0].opties, korf[1].opties, null]);
  assert.deepEqual(dataVanHash(hash).map((x) => [x.auto, x.van]), [[true, ["in"]], [false, ["in", "c0"]], [false, ["c1"]]]);
});
test("een korf zonder instellingen houdt dezelfde link, en oude links blijven werken", () => {
  assert.equal(hashVanData([{ id: "voz", r: 0, c: 0, van: ["in"], auto: true, opties: null }, { id: "who", r: 0, c: 1, van: ["c0"], auto: false }]), "voz.0.0.in,who.0.1.c0.h");
  assert.deepEqual(dataVanHash("voz.0.0.in,who.0.1.c0.h").map((x) => [x.id, x.auto, x.opties]), [["voz", true, null], ["who", false, null]]);
});
test("onleesbare instellingen in een link worden genegeerd", () => {
  for (const x of ["", "%%%", "bm9wZQ", btoa("[1]"), btoa("3"), "a".repeat(20_000)]) assert.equal(uitpakOpties(x), null);
});

test("vaste verbeteringen: hele woorden, langste eerst, niet dubbel", () => {
  const v = leesVervangingen("kerk straat = Kerkstraat\nkerk=Kerk\nzonder teken\n = leeg\njan = piet\npiet = klaas\nC++ = Rust");
  assert.equal(v.length, 5);
  assert.equal(vervangTekst("De KERK  straat, kerkklok en jan. C++!", v), "De Kerkstraat, kerkklok en piet. Rust!");
  assert.equal(vervangTekst("$& blijft", [["blijft", "$&$1"]]), "$& $&$1");
});
test("vaste verbeteringen op woorden houden leestekens en tijden", () => {
  const w = [{ text: "De", start: 0, end: 1 }, { text: "kerk", start: 1, end: 2 }, { text: "straat,", start: 2, end: 3 }, { text: "ja", start: 3, end: 4 }];
  assert.deepEqual(vervangWoorden(w, [["kerk straat", "Kerkstraat"]]), [w[0], { text: "Kerkstraat,", start: 1, end: 3 }, w[3]]);
  assert.equal(vervangWoorden(w, []), w);
});
