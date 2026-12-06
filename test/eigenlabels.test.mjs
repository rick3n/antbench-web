import { test } from "node:test";
import assert from "node:assert/strict";
import { elfproef, ibanKlopt, regelVondsten, maskeerSpans, labelNaam, leesLabels, woordenVan } from "../src/ketting/eigenlabels.js";

test("elfproef", () => {
  assert.equal(elfproef("111222333"), true);
  assert.equal(elfproef("123456782"), true);
  assert.equal(elfproef("123456789"), false);
  assert.equal(elfproef("000000000"), false);
});
test("iban mod-97", () => {
  assert.equal(ibanKlopt("NL91 ABNA 0417 1643 00"), true);
  assert.equal(ibanKlopt("NL91ABNA0417164301"), false);
});
test("regels vinden vaste vormen", () => {
  const t = "BSN 111222333, rekening NL91 ABNA 0417 1643 00, auto 12-ABC-3 en GV-123-K, postcode 1234 AB en 5678SS, mail jan@voorbeeld.nl, bel 06-12345678. Zaak 123456789.";
  const v = regelVondsten(t).map((x) => [x.label, t.slice(x.start, x.eind)]);
  assert.deepEqual(v, [
    ["BSN", "111222333"], ["IBAN", "NL91 ABNA 0417 1643 00"], ["KENTEKEN", "12-ABC-3"], ["KENTEKEN", "GV-123-K"],
    ["POSTCODE", "1234 AB"], ["EMAIL", "jan@voorbeeld.nl"], ["TELEFOON", "06-12345678"],
  ]);
});
test("datum en zaaknummer", () => {
  const t = "Rick van 9-9-64 heeft zaaknummer 235666, kenmerk: AB-2026/12. Om 10.30 uur, versie 1.2.3, op 31/12/2026.";
  assert.deepEqual(regelVondsten(t).map((x) => [x.label, t.slice(x.start, x.eind)]), [
    ["DATUM", "9-9-64"], ["DATUM", "31/12/2026"], ["ZAAKNUMMER", "235666"], ["ZAAKNUMMER", "AB-2026/12"],
  ]);
});
test("maskeren: zelfde tekst zelfde nummer, Redact-plaatshouders blijven, nummering loopt door", () => {
  const t = "[PERSOON_1] woont op 1234 AB. Mevrouw de Vries belde. De Vries en Bakker; postcode 1234AB.";
  const vind = (s, label, score = 0.8) => { const i = t.indexOf(s); return { start: i, eind: i + s.length, label, score }; };
  const spans = [
    ...regelVondsten(t), vind("[PERSOON_1]", "persoon", 0.9), vind("de Vries", "persoon"), vind("Mevrouw de Vries", "persoon", 0.6),
    vind("De Vries", "persoon", 0.7), vind("Bakker", "persoon", 0.9),
  ];
  const r = maskeerSpans(t, spans, [{ label: "PERSOON", placeholder: "[PERSOON_1]", original: "Jan" }]);
  assert.equal(r.tekst, "[PERSOON_1] woont op [POSTCODE_1]. Mevrouw [PERSOON_2] belde. [PERSOON_2] en [PERSOON_3]; postcode [POSTCODE_2].");
  assert.deepEqual(r.pgg.map((i) => i.placeholder), ["[PERSOON_1]", "[POSTCODE_1]", "[PERSOON_2]", "[PERSOON_3]", "[POSTCODE_2]"]);
});
test("labels", () => {
  assert.equal(labelNaam("zaak nummer"), "ZAAK_NUMMER");
  assert.equal(labelNaam("geboortedatum"), "GEBOORTEDATUM");
  assert.equal(labelNaam("e-mail"), "E_MAIL");
  assert.deepEqual(leesLabels("persoon, zaaknummer;\nx, adres"), ["persoon", "zaaknummer", "adres"]);
  assert.deepEqual(woordenVan("de Vries-Jansen.").map((w) => w[0]), ["de", "Vries-Jansen", "."]);
});
