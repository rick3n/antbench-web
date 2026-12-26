// Persoonsgegevens vervangen door codes met een hash en later terugzetten (wens Rick, 26 dec 2026).
// Dezelfde codes en dezelfde afspraken als in de iPhone-app (ios/App/Schoner.swift): [VOORNAAM-7F3A].
//
// De code is het begin van een HMAC-SHA256 over het gegeven, met een willekeurige sleutel per stuk. Een gewone hash van
// een naam is met een namenlijst zo terug te rekenen; met een geheime sleutel niet. Omdat elk stuk zijn eigen sleutel
// heeft, valt het op als een antwoord bij een ander stuk hoort: met [GIVEN_NAME_1] kwam daar ongemerkt een verkeerde naam.
//
// Stukken van vóór versie 0.39 hebben genummerde plaatshouders ([GIVEN_NAME_1]). Terugzetten kan ze allebei.
// Zuivere functies zonder browser of model, los te testen (test/codes.test.mjs).

/** Een plaatshouder in de tekst, met hash of (van vroeger) met een nummer. Zonder vlaggen of ankers, om in te bouwen. */
export const PLAATSHOUDER = String.raw`\[[A-Z][A-Z0-9_]*(?:_\d+|-[0-9A-F]{4,})\]`;

/** Labels van Redact, met de namen die de iPhone-app gebruikt. */
const REDACT_LABELS = {
  GIVEN_NAME: "VOORNAAM", SURNAME: "ACHTERNAAM", STREET_NAME: "STRAAT", BUILDING_NUMBER: "HUISNUMMER", SECONDARY_ADDRESS: "TOEVOEGING", CITY: "PLAATS",
  STATE: "PROVINCIE", ZIP_CODE: "POSTCODE", EMAIL: "EMAIL", PHONE: "TELEFOON", CREDIT_CARD: "CREDITCARD", BANK_ACCOUNT: "REKENING", ROUTING_NUMBER: "BANKCODE",
  IP_ADDRESS: "IPADRES", URL: "WEBADRES", GOVERNMENT_ID: "IDNUMMER", PASSPORT: "PASPOORT", DRIVERS_LICENSE: "RIJBEWIJS", TAX_ID: "BELASTINGNUMMER",
  SSN: "BSN", IMEI: "IMEI", ORG: "ORGANISATIE",
};
/** Welk Redact-label bij een vaste regel hoort: wie e-mail uitzet bij de bij, wil ook de regel voor e-mail niet. */
const REGEL_BIJ_REDACT = { BSN: "SSN", IBAN: "BANK_ACCOUNT", POSTCODE: "ZIP_CODE", EMAIL: "EMAIL", TELEFOON: "PHONE" };
export const regelMag = (label, gekozen) => !gekozen || !REGEL_BIJ_REDACT[label] || gekozen.includes(REGEL_BIJ_REDACT[label]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const gelijk = (s) => s.trim().split(/\s+/).join(" ").toLowerCase();
const raakt = (a, b) => a.start < b.eind && b.start < a.eind;
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
export const nieuweSleutel = () => hex(crypto.getRandomValues(new Uint8Array(32)));

function heleWoorden(woord, tekst, vlaggen = "gu") {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${woord.split(/\s+/).map(esc).join("\\s+")}(?![\\p{L}\\p{N}])`, vlaggen);
  return [...tekst.matchAll(re)].map((m) => ({ start: m.index, eind: m.index + m[0].length }));
}

// --- Vondsten ----------------------------------------------------------------------
/** De vondsten van Redact als { start, eind, label }, met de namen van de app. */
export const redactVondsten = (items) => items.flatMap((i) => netjes({ start: i.start, eind: i.end, label: REDACT_LABELS[i.label] ?? i.label }, i.original));
/** Redact pakt soms een woord te veel mee ("Tom de") of twee keer dezelfde naam over een zinsgrens ("Tom. Tom"). */
function netjes(v, s) {
  if (s == null || (v.label !== "VOORNAAM" && v.label !== "ACHTERNAAM")) return [v];
  const dubbel = /^(.+?)[.!?,;:]\s+\1$/su.exec(s);
  if (dubbel) return [{ ...v, eind: v.start + dubbel[1].length }, { ...v, start: v.eind - dubbel[1].length }];
  const staart = v.label === "VOORNAAM" && /(?<=\S)(?:\s+\p{Ll}[\p{Ll}']*)+$/u.exec(s);
  return [staart ? { ...v, eind: v.start + staart.index } : v];
}
/** Namen uit de eigen lijst (zie leesNamenlijst), ook verhaspeld; terug komt de eerste, juiste schrijfwijze. */
export const lijstVondsten = (tekst, lijst) => (lijst ?? []).flatMap((p) => p.varianten.map((v) => [v, p])).sort(([a], [b]) => b.length - a.length)
  .flatMap(([v, p]) => heleWoorden(v, tekst, "giu").map((plek) => ({ ...plek, label: "NAAM", naam: p.naam, rol: p.rol, uitLijst: true })));

// --- Maskeren ----------------------------------------------------------------------
/**
 * Vervangt de vondsten door codes. Bij overlap wint de eerste in de lijst; wat er van de ander buiten valt krijgt een
 * eigen code, zodat een halve naam nooit blijft staan. Dezelfde naam krijgt overal dezelfde code, ook op plekken die
 * niet als vondst zijn aangeleverd. Codes van een eerdere bij (bestaand) blijven staan.
 */
export async function maskeer(tekst, vondsten, { bestaand = [], sleutel = nieuweSleutel() } = {}) {
  const pgg = [...bestaand], bekend = pgg.map((i) => i.placeholder).filter(Boolean);
  const bezet = bekend.length ? [...tekst.matchAll(new RegExp(bekend.map(esc).join("|"), "g"))].map((m) => ({ start: m.index, eind: m.index + m[0].length })) : [];
  const gekozen = [];
  const vrij = (v) => !bezet.some((b) => raakt(b, v)) && !gekozen.some((g) => raakt(g, v));
  for (const v of vondsten) {
    if (v.eind <= v.start || v.eind > tekst.length) continue;
    if (vrij(v)) { gekozen.push(v); continue; }
    let resten = [v];
    for (const b of [...bezet, ...gekozen]) resten = resten.flatMap((r) => (raakt(b, r) ? [{ ...r, eind: b.start }, { ...r, start: b.eind }].filter((x) => x.eind > x.start) : [r]));
    for (const r of resten) {
      const m = /[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/su.exec(tekst.slice(r.start, r.eind));
      if (m) gekozen.push({ label: r.label, bron: r.bron, score: r.score, start: r.start + m.index, eind: r.start + m.index + m[0].length, rest: true });
    }
  }
  // Een model mist soms een latere vindplaats van iets wat het eerder wél vond. Losse huisnummers niet: "123" kan van alles zijn.
  for (const v of gekozen.filter((g) => !g.rest && g.label !== "HUISNUMMER" && g.eind - g.start >= 3).sort((a, b) => (b.eind - b.start) - (a.eind - a.start))) {
    for (const plek of heleWoorden(tekst.slice(v.start, v.eind), tekst)) if (vrij(plek)) gekozen.push({ ...v, ...plek });
  }
  gekozen.sort((a, b) => a.start - b.start);

  const hmac = gekozen.length ? await crypto.subtle.importKey("raw", Uint8Array.from(sleutel.match(/../g), (x) => parseInt(x, 16)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]) : null;
  const rollen = new Map(); let uit = "", vanaf = 0;
  for (const v of gekozen) {
    const origineel = v.naam ?? tekst.slice(v.start, v.eind), g = gelijk(origineel);
    let item = pgg.find((i) => i.label === v.label && i.original != null && gelijk(i.original) === g);
    if (!item) {
      const h = hex(new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode(`${v.label}|${g}`))));
      let n = 4; while (pgg.some((i) => i.placeholder?.endsWith(`-${h.slice(0, n)}]`))) n += 2;
      item = { label: v.label, placeholder: `[${v.label}-${h.slice(0, n)}]`, original: origineel, ...(v.bron ? { score: Math.round(v.score * 100) / 100, bron: v.bron } : {}) };
      pgg.push(item);
    }
    if (v.rol) rollen.set(item.placeholder, v.rol);
    uit += tekst.slice(vanaf, v.start) + item.placeholder; vanaf = v.eind;
  }
  return { tekst: uit + tekst.slice(vanaf), pgg, codesleutel: sleutel, rollen: [...rollen].map(([placeholder, rol]) => ({ placeholder, rol })), uitLijst: gekozen.filter((v) => v.uitLijst).length };
}

/** Lijsten van twee takken in de korf samenvoegen. Betekent één plaatshouder in beide iets anders, dan is hij onbruikbaar. */
export function voegLijstenSamen(lijsten) {
  const per = new Map(), fout = new Set();
  for (const i of lijsten.flat()) {
    const al = per.get(i.placeholder);
    if (!al) per.set(i.placeholder, i); else if (gelijk(al.original ?? "") !== gelijk(i.original ?? "")) fout.add(i.placeholder);
  }
  return [...per.values()].filter((i) => !fout.has(i.placeholder));
}

// --- Terugzetten -------------------------------------------------------------------
/**
 * Eén keer door de tekst, zodat een teruggezet gegeven nooit zelf weer als code wordt gelezen. Een taalmodel laat soms de
 * haken weg, schrijft kleine letters, of zet er bij het kopiëren backslashes in; dat mag. Codes die het model bedacht
 * of verhaspelde blijven staan (onbekend). ongebruikt: gegevens die niet in het antwoord voorkomen.
 */
export function zetTerug(tekst, pgg) {
  const items = (pgg ?? []).filter((i) => i.placeholder && i.original != null), per = new Map(items.map((i) => [i.placeholder.slice(1, -1), i]));
  const labels = [...new Set([...Object.values(REDACT_LABELS), "NAAM", "IBAN", "KENTEKEN", "DATUM", "ZAAKNUMMER", ...items.map((i) => i.label).filter((l) => /^[A-Z0-9_]+$/.test(l ?? ""))])]
    .sort((a, b) => b.length - a.length).map((l) => l.replace(/_/g, "\\\\?_")).join("|");
  const code = `(?:${labels})\\\\?[-‐‑–][0-9A-F]{4,}`;
  const re = new RegExp(`\\\\?\\[(?:${code}|[A-Z][A-Z0-9_\\\\]*_\\d+)\\\\?\\]|(?<![\\p{L}\\p{N}_-])${code}(?![\\p{L}\\p{N}])`, "giu");
  const gebruikt = new Set(), onbekend = new Set(); let teruggezet = 0;
  const uit = tekst.replace(re, (gevonden) => {
    const id = gevonden.replace(/[\\[\]]/g, "").replace(/[‐‑–]/g, "-").toUpperCase(), i = per.get(id);
    if (!i) { if (new RegExp(PLAATSHOUDER).test(gevonden.replace(/\\/g, "")) || (!gevonden.includes("[") && gevonden === id)) onbekend.add(gevonden); return gevonden; }
    teruggezet++; gebruikt.add(i); return schoonOrigineel(i.original);
  });
  return { tekst: uit, teruggezet, ongebruikt: items.filter((i) => !gebruikt.has(i)), onbekend: [...onbekend] };
}
/** Lijsten van vóór 0.39: Redact nam soms twee keer dezelfde naam over een zinsgrens samen ("Tom. Tom"). */
const schoonOrigineel = (o) => /^(.+?)[.!?,;:]\s+\1$/.exec(o.trim())?.[1] ?? o;
