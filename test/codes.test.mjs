import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { maskeer, zetTerug, redactVondsten, lijstVondsten, regelMag, voegLijstenSamen, nieuweSleutel, PLAATSHOUDER } from "../src/ketting/codes.js";
import { regelVondsten } from "../src/ketting/eigenlabels.js";
import { leesNamenlijst } from "../src/ketting/transcript.js";

const SLEUTEL = "ab".repeat(32);
const vind = (t, s, label, meer = {}) => { const start = t.indexOf(s); return { start, eind: start + s.length, label, ...meer }; };
const doe = (t, extra = [], o = {}) => maskeer(t, [...regelVondsten(t), ...extra], { sleutel: SLEUTEL, ...o });

test("heen en terug geeft dezelfde tekst en er lekt niets", async () => {
  const t = "Tom de Wit (BSN 123456782) mailt tom@voorbeeld.nl. Tom belt 06-12345678 over zaaknummer: Z-2026/0042, kenteken AB-12-CD 👍.";
  const r = await doe(t, [vind(t, "Tom", "VOORNAAM"), vind(t, "Wit", "ACHTERNAAM")]);
  for (const geheim of ["Tom", "Wit", "123456782", "tom@voorbeeld.nl", "06-12345678", "Z-2026/0042", "AB-12-CD"]) assert.ok(!r.tekst.includes(geheim), geheim);
  const terug = zetTerug(r.tekst, r.pgg);
  assert.equal(terug.tekst, t); assert.deepEqual([terug.ongebruikt, terug.onbekend], [[], []]);
});
test("dezelfde code als de iPhone-app bij dezelfde sleutel", async () => {
  const r = await doe("Anna  Maria", [{ start: 0, eind: 11, label: "VOORNAAM" }]);
  const h = createHmac("sha256", Buffer.from(SLEUTEL, "hex")).update("VOORNAAM|anna maria").digest("hex").slice(0, 4).toUpperCase();
  assert.equal(r.tekst, `[VOORNAAM-${h}]`);
  assert.match(r.tekst, new RegExp(`^${PLAATSHOUDER}$`));
});
test("dezelfde naam overal dezelfde code, een andere sleutel een andere", async () => {
  const t = "Anna belt. Later mailt Anna. Annabel niet.", r = await doe(t, [vind(t, "Anna", "VOORNAAM")]);
  assert.equal(r.pgg.length, 1);
  assert.equal(r.tekst, `${r.pgg[0].placeholder} belt. Later mailt ${r.pgg[0].placeholder}. Annabel niet.`);
  assert.notEqual((await doe(t, [vind(t, "Anna", "VOORNAAM")], { sleutel: nieuweSleutel() })).tekst, r.tekst);
});
test("gelijke hash wordt langer, nooit dubbel", async () => {
  const t = Array.from({ length: 1500 }, (_, i) => `Naam${i}x`).join(" ");
  const r = await doe(t, [...t.matchAll(/\S+/g)].map((m) => ({ start: m.index, eind: m.index + m[0].length, label: "NAAM" })));
  assert.equal(new Set(r.pgg.map((i) => i.placeholder)).size, 1500);
  assert.equal(zetTerug(r.tekst, r.pgg).tekst, t);
});
test("bij overlap blijft er geen halve naam staan", async () => {
  const t = "Volgens Jan Bakker klopt het.", r = await doe(t, [vind(t, "Bakker", "NAAM"), vind(t, "Jan Bakker", "PERSON")]);
  assert.ok(!/Jan|Bakker/.test(r.tekst)); assert.equal(zetTerug(r.tekst, r.pgg).tekst, t);
});
test("een volgende bij laat codes staan en gebruikt dezelfde code voor dezelfde naam", async () => {
  const a = await doe("Anna woont in Ede.", [{ start: 0, eind: 4, label: "VOORNAAM" }]);
  const t = `${a.tekst} Anna belt.`, b = await maskeer(t, [{ start: 0, eind: t.length, label: "ZIN" }], { bestaand: a.pgg, sleutel: a.codesleutel });
  assert.ok(b.tekst.startsWith(a.pgg[0].placeholder)); assert.equal(zetTerug(b.tekst, b.pgg).tekst, "Anna woont in Ede. Anna belt.");
  const c = await maskeer(t, [vind(t, "Anna", "VOORNAAM")], { bestaand: a.pgg, sleutel: a.codesleutel });
  assert.equal(c.pgg.length, 1);
});
test("Redact: labels van de app, en te veel meegepakte woorden", async () => {
  const items = (t, s, label) => { const v = vind(t, s, label); return redactVondsten([{ label, original: s, start: v.start, end: v.eind }]).map((x) => [x.label, t.slice(x.start, x.eind)]); };
  assert.deepEqual(items("Ik zag Tom de hele dag", "Tom de hele dag", "GIVEN_NAME"), [["VOORNAAM", "Tom"]]);
  assert.deepEqual(items("Dag Tom. Tom lacht", "Tom. Tom", "GIVEN_NAME"), [["VOORNAAM", "Tom"], ["VOORNAAM", "Tom"]]);
  assert.deepEqual(items("bel de vries", "de vries", "SURNAME"), [["ACHTERNAAM", "de vries"]]);
});
test("namenlijst: verhaspeld gemaskeerd, juiste naam terug, rol bij de code", async () => {
  const lijst = leesNamenlijst("De Vries | De Ves = voorzitter\nBakker = budgethouder"), t = "Mevrouw de Ves en de Heren Bakker beslissen. De Vries ook. De bakkerij is dicht.";
  const r = await doe(t, lijstVondsten(t, lijst));
  assert.equal(r.pgg.length, 2); assert.equal(r.uitLijst, 3);
  assert.deepEqual(r.rollen.map((x) => x.rol), ["voorzitter", "budgethouder"]);
  assert.equal(zetTerug(r.tekst, r.pgg).tekst, "Mevrouw De Vries en de Heren Bakker beslissen. De Vries ook. De bakkerij is dicht.");
});
test("rommelig antwoord van een taalmodel", () => {
  const pgg = [{ label: "VOORNAAM", placeholder: "[VOORNAAM-7F3A]", original: "Anna" }, { label: "PLAATS", placeholder: "[PLAATS-09BC]", original: "Ede" }, { label: "CASE_NUMBER", placeholder: "[CASE_NUMBER-12AB]", original: "$& 7" }];
  const r = zetTerug("voornaam-7f3a, **[Voornaam-7F3A]** en \\[VOORNAAM-7F3A\\]s fiets; [CASE\\_NUMBER-12AB], [VOORNAAM-0000]. Datum-2026 en [1].", pgg);
  assert.equal(r.tekst, "Anna, **Anna** en Annas fiets; $& 7, [VOORNAAM-0000]. Datum-2026 en [1].");
  assert.equal(r.teruggezet, 4); assert.deepEqual(r.onbekend, ["[VOORNAAM-0000]"]); assert.deepEqual(r.ongebruikt.map((i) => i.original), ["Ede"]);
});
test("oude stukken met nummers blijven werken", () => {
  const pgg = [{ label: "GIVEN_NAME", placeholder: "[GIVEN_NAME_1]", original: "Tom. Tom" }, { label: "GIVEN_NAME", placeholder: "[GIVEN_NAME_11]", original: "Anna" }, { label: "PERSOON", placeholder: "[PERSOON_1]", original: "De Vries" }];
  const r = zetTerug("[GIVEN_NAME_1], [GIVEN_NAME_11] en [PERSOON_1] zagen [SURNAME_3].", pgg);
  assert.equal(r.tekst, "Tom, Anna en De Vries zagen [SURNAME_3]."); assert.deepEqual(r.onbekend, ["[SURNAME_3]"]);
});
test("takken samenvoegen: een dubbelzinnige plaatshouder valt af", () => {
  const i = (placeholder, original) => ({ label: "X", placeholder, original });
  assert.deepEqual(voegLijstenSamen([[i("[A_1]", "Tom"), i("[A-1234]", "Jan")], [i("[A_1]", "Piet"), i("[A-1234]", "jan")]]).map((x) => x.placeholder), ["[A-1234]"]);
});
test("een uitgezet label zet ook de vaste regel uit", () => {
  assert.equal(regelMag("EMAIL", ["PHONE"]), false); assert.equal(regelMag("TELEFOON", ["PHONE"]), true); assert.equal(regelMag("KENTEKEN", []), true); assert.equal(regelMag("BSN"), true);
});
