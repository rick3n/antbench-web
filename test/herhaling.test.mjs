// Draaien met: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { herhalingWeg } from "../src/ketting/herhaling.js";

const a = "De privacyverklaring vereist de naam en het e-mailadres van de gebruiker voor Contabo-contact, evenals het land van de server van de VPS.";
const b = "De privacyverklaring vereist de naam en het e-mailadres van de gebruiker voor Contabo-contact plus het land van de server van de VPS.";

test("dezelfde alinea met scheidingslijnen ertussen blijft één keer over", () => {
  const r = herhalingWeg(`---\n${a}\n---\n${b}\n---\n${b}\n---\n${b.slice(0, 90)}`);
  assert.equal(r.tekst, a); assert.equal(r.weg, 3);
});

test("gewone alinea's blijven staan", () => {
  const t = "Het college besluit de subsidie toe te kennen aan de vereniging.\n\nDe wethouder licht het besluit volgende week toe in de raad.\n\n- Bakker: belt de vereniging (vrijdag)";
  assert.deepEqual(herhalingWeg(t), { tekst: t, weg: 0 });
});

test("een lijstregel die terugkomt, valt weg", () => {
  assert.deepEqual(herhalingWeg("- Bakker: belt de vereniging (vrijdag)\n- De Vries: stuurt het verslag\n- Bakker: belt de vereniging (vrijdag)"), { tekst: "- Bakker: belt de vereniging (vrijdag)\n- De Vries: stuurt het verslag", weg: 1 });
});
