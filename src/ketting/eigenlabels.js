// Eigen labels zoeken (wens Rick, 6 dec 2026): persoonsgegevens maskeren op labels in gewone taal.
//
// Twee lagen, en de vaste laag gaat voor:
//  1. Vaste vormen met regels, zonder model: BSN (elfproef), IBAN (mod-97), kenteken (Nederlandse sidecodes),
//     postcode, e-mailadres, telefoonnummer. Voorspelbaar, en een geldig BSN wordt nooit gemist.
//  2. GLiNER (gliner_multi_pii-v1, Apache 2.0, int8 ±350 MB) voor de labels die je zelf opgeeft, zoals "persoon"
//     of "zaaknummer". GLiNER wijst de plek in de tekst aan in plaats van een antwoord te schrijven, dus het kan
//     niets verzinnen. De voor- en nabewerking volgt het pakket `gliner` (MIT, Ihor Stepanov), hier herschreven op
//     onze eigen onnxruntime-web en Transformers.js, zodat er geen tweede (oude) kopie van beide meekomt.
//
// De uitkomst past in hetzelfde pakket als Redact: [LABEL_N]-plaatshouders in de tekst en een pgg-lijst met het
// origineel, zodat "Namen terugzetten" er ook mee werkt.

let setStatus = () => {}, setProgress = () => {};

// --- 1. Vaste vormen ---------------------------------------------------------------
export function elfproef(cijfers) {
  if (!/^\d{9}$/.test(cijfers) || /^0{9}$/.test(cijfers)) return false;
  let s = 0; for (let i = 0; i < 8; i++) s += Number(cijfers[i]) * (9 - i);
  return (s - Number(cijfers[8])) % 11 === 0;
}
export function ibanKlopt(iban) {
  const t = iban.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(t)) return false;
  const r = (t.slice(4) + t.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0; for (const c of r) m = (m * 10 + Number(c)) % 97;
  return m === 1;
}
// Nederlandse kentekens: zes tekens in drie groepen met streepjes (sidecodes 1 t/m 14).
const KENTEKEN = /(?<![\p{L}\p{N}-])(?:[A-Z]{2}-\d{2}-\d{2}|\d{2}-\d{2}-[A-Z]{2}|\d{2}-[A-Z]{2}-\d{2}|[A-Z]{2}-\d{2}-[A-Z]{2}|[A-Z]{2}-[A-Z]{2}-\d{2}|\d{2}-[A-Z]{2}-[A-Z]{2}|\d{2}-[A-Z]{3}-\d|\d-[A-Z]{3}-\d{2}|[A-Z]{2}-\d{3}-[A-Z]|[A-Z]-\d{3}-[A-Z]{2}|[A-Z]{3}-\d{2}-[A-Z]|[A-Z]-\d{2}-[A-Z]{3}|\d-[A-Z]{2}-\d{3}|\d{3}-[A-Z]{2}-\d)(?![\p{L}\p{N}-])/gu;
const REGELS = [
  ["BSN", /(?<![\p{L}\p{N}])(\d{3}[ .]?\d{2}[ .]?\d{2}[ .]?\d{2}|\d{4}[ .]?\d{2}[ .]?\d{3})(?![\p{L}\p{N}])/gu, (m) => elfproef(m.replace(/\D/g, ""))],
  ["IBAN", /(?<![\p{L}\p{N}])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![\p{L}\p{N}])/gu, ibanKlopt],
  ["KENTEKEN", KENTEKEN, () => true],
  ["POSTCODE", /(?<![\p{L}\p{N}])[1-9]\d{3} ?(?!SA|SD|SS)[A-Z]{2}(?![\p{L}\p{N}])/gu, () => true],
  ["EMAIL", /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[A-Za-z]{2,}(?![\p{L}\p{N}])/gu, () => true],
  // Datums in cijfers (9-9-64, 09/09/1964, 9.9.1964): vaak een geboortedatum, en een datum maskeren kost weinig.
  ["DATUM", /(?<![\p{L}\p{N}\-/.])(?:0?[1-9]|[12]\d|3[01])([-/.])(?:0?[1-9]|1[0-2])\1(?:\d{2}|\d{4})(?![\p{L}\p{N}\-/]|\.\d)/gu, () => true],
  // Een nummer direct na zaaknummer, dossiernummer, kenmerk of referentie (met of zonder dubbele punt).
  ["ZAAKNUMMER", /(?<=\b(?:zaak|dossier|klant|cliënt|client|referentie)(?:nummer|nr\.?)\s*:?\s*|\bkenmerk\s*:?\s*)[A-Z0-9][A-Z0-9./-]{3,}(?<![./-])/giu, () => true],
  ["TELEFOON", /(?<![\p{L}\p{N}+])(?:\+31|0031|0)(?:[ -]?\(?0?\)?[ -]?)?(?:\d[ -]?){8}\d(?![\p{L}\p{N}])/gu, (m) => m.replace(/\D/g, "").length >= 10],
];
/** Vondsten van de vaste regels: { start, eind, label, score: 1 }, per regel in volgorde van de tekst. */
export function regelVondsten(tekst) {
  const uit = [];
  for (const [label, re, klopt] of REGELS) for (const m of tekst.matchAll(re)) {
    const v = { start: m.index, eind: m.index + m[0].length, label, score: 1 };
    // Een eerdere regel gaat voor: de cijfers in een IBAN zijn geen telefoonnummer.
    if (klopt(m[0]) && !uit.some((u) => u.start < v.eind && v.start < u.eind)) uit.push(v);
  }
  return uit;
}

// --- Maskeren ----------------------------------------------------------------------
/** "zaak nummer" → "ZAAKNUMMER"; zo past het in [LABEL_N], net als de plaatshouders van Redact. */
export const labelNaam = (l) => l.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "LABEL";
/**
 * Vondsten in de tekst vervangen door plaatshouders. Bij overlap wint een regel, daarna de hoogste score.
 * Wat al een plaatshouder is (van Redact) blijft staan. Dezelfde tekst met hetzelfde label krijgt hetzelfde nummer,
 * en de nummers gaan verder waar een eerdere bij gebleven was.
 */
export function maskeerSpans(tekst, spans, bestaand = []) {
  const bezet = [...tekst.matchAll(/\[[A-Z0-9_]+_\d+\]/g)].map((m) => ({ start: m.index, eind: m.index + m[0].length }));
  const raakt = (a, b) => a.start < b.eind && b.start < a.eind;
  const gekozen = [];
  for (const s of [...spans].sort((a, b) => b.score - a.score || (b.eind - b.start) - (a.eind - a.start))) {
    if (s.eind <= s.start || bezet.some((b) => raakt(s, b)) || gekozen.some((g) => raakt(s, g))) continue;
    gekozen.push(s);
  }
  gekozen.sort((a, b) => a.start - b.start);
  const pgg = [...bestaand], hoogste = {};
  for (const i of pgg) { const m = /^\[(.+)_(\d+)\]$/.exec(i.placeholder ?? ""); if (m) hoogste[m[1]] = Math.max(hoogste[m[1]] ?? 0, Number(m[2])); }
  const per = new Map(); let uit = "", vanaf = 0, nieuw = 0;
  for (const s of gekozen) {
    const label = labelNaam(s.label), origineel = tekst.slice(s.start, s.eind), sleutel = `${label}|${origineel.replace(/\s+/g, " ").toLowerCase()}`;
    let ph = per.get(sleutel);
    if (!ph) { ph = `[${label}_${(hoogste[label] = (hoogste[label] ?? 0) + 1)}]`; per.set(sleutel, ph); pgg.push({ label, placeholder: ph, original: origineel, score: Math.round(s.score * 100) / 100, bron: s.score === 1 ? "regel" : "GLiNER" }); nieuw++; }
    uit += tekst.slice(vanaf, s.start) + ph; vanaf = s.eind;
  }
  return { tekst: uit + tekst.slice(vanaf), pgg, nieuw, vondsten: gekozen.length };
}

// --- 2. GLiNER -----------------------------------------------------------------------
const GLINER = "onnx-community/gliner_multi_pii-v1";
let gliner = null;
/** Welke rekenversie van het model. int8 is klein maar kan door het afronden zwakker zijn; fp32 is het origineel. */
export const GLINER_VARIANTEN = { int8: ["onnx/model_int8.onnx", "±350 MB"], fp32: ["onnx/model.onnx", "±1,2 GB"] };
/** Woorden zoals GLiNER ze telt, met hun plek in de tekst. */
export function woordenVan(tekst) { return [...tekst.matchAll(/\w+(?:[-_]\w+)*|\S/gu)].map((m) => [m[0], m.index, m.index + m[0].length]); }

async function laadGliner(variant = "int8") {
  if (gliner?.variant === variant) return gliner;
  if (gliner) { await gliner.sessie.release?.().catch?.(() => {}); gliner = null; }
  const [pad, maat] = GLINER_VARIANTEN[variant] ?? GLINER_VARIANTEN.int8;
  const ui = await import("../ui.js"); ({ setStatus, setProgress } = ui);
  setStatus(`GLiNER laden (${variant}, ${maat} bij het eerste gebruik)…`);
  const tf = await import("@huggingface/transformers");
  tf.env.allowLocalModels = false;
  const tok = await tf.AutoTokenizer.from_pretrained(GLINER);
  const cfg = await (await fetch(`https://huggingface.co/${GLINER}/resolve/main/gliner_config.json`)).json();
  const ort = await import("onnxruntime-web");
  ort.env.wasm.wasmPaths = `${ui.BASE}ort/`;
  const r = await fetch(`https://huggingface.co/${GLINER}/resolve/main/${pad}`);
  if (!r.ok) throw new Error(`GLiNER-model niet te halen (HTTP ${r.status})`);
  const totaal = +r.headers.get("content-length") || 0, lezer = r.body.getReader(), stukken = []; let binnen = 0;
  for (;;) { const { done, value } = await lezer.read(); if (done) break; stukken.push(value); binnen += value.length; if (totaal) setProgress(binnen / totaal); }
  const bytes = new Uint8Array(binnen); let o = 0; for (const s of stukken) { bytes.set(s, o); o += s.length; }
  const sessie = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  // Controle op de tokenizer: de labelmarkeringen moeten elk één token zijn, anders leest het model de labels verkeerd.
  const ent = Array.from(tok.encode("<<ENT>>")).slice(1, -1);
  if (ent.length !== 1) console.warn("GLiNER: <<ENT>> valt uiteen in", ent);
  return (gliner = { ort, tok, sessie, variant, maxBreedte: cfg.max_width ?? 12 });
}

async function glinerStuk(tekst, woorden, labels, drempel, beste) {
  const { ort, tok, sessie, maxBreedte } = gliner;
  const enc = (w) => { const ids = tok.encode(w); return Array.from(ids).slice(1, -1); };
  const prompt = labels.flatMap((l) => ["<<ENT>>", l]).concat("<<SEP>>");
  const ids = [1], aandacht = [1], wmask = [0]; let c = 1;
  [...prompt, ...woorden.map((w) => w[0])].forEach((w, wi) => {
    enc(w).forEach((t, ti) => { ids.push(t); aandacht.push(1); wmask.push(wi < prompt.length ? 0 : ti === 0 ? c++ : 0); });
  });
  ids.push(tok.sep_token_id ?? 2); aandacht.push(1); wmask.push(0);
  const n = woorden.length, spanIdx = [], spanMask = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < maxBreedte; j++) { spanIdx.push(i, Math.min(i + j, n - 1)); spanMask.push(i + j < n); }
  const T = ort.Tensor, L = ids.length, big = (a) => BigInt64Array.from(a.map(BigInt));
  const out = await sessie.run({
    input_ids: new T("int64", big(ids), [1, L]), attention_mask: new T("int64", big(aandacht), [1, L]), words_mask: new T("int64", big(wmask), [1, L]),
    text_lengths: new T("int64", big([n]), [1, 1]), span_idx: new T("int64", big(spanIdx), [1, n * maxBreedte, 2]), span_mask: new T("bool", Uint8Array.from(spanMask.map(Number)), [1, n * maxBreedte]),
  });
  const log = out.logits.data, k = labels.length, uit = [];
  for (let id = 0; id < log.length; id++) {
    const p = 1 / (1 + Math.exp(-log[id]));
    const start = Math.floor(id / (maxBreedte * k)) % n, eind = start + (Math.floor(id / k) % maxBreedte);
    if (eind >= n) continue;
    const v = { start: woorden[start][1], eind: woorden[eind][2], label: labels[id % k], score: p };
    // De beste kandidaat per label onthouden, ook onder de drempel: zo zie je hoe dicht het model erbij zat.
    if (!(beste[v.label]?.score >= p)) beste[v.label] = { ...v, tekst: tekst.slice(v.start, v.eind) };
    if (p >= drempel) uit.push(v);
  }
  return uit;
}

/**
 * GLiNER over de hele tekst, in stukken van hooguit 200 woorden (het model leest maximaal 512 tokens, de labels tellen
 * mee). Geeft de vondsten boven de drempel en per label de beste kandidaat, ook als die eronder bleef.
 */
export async function glinerVondsten(tekst, labels, { drempel = 0.4, variant = "int8" } = {}) {
  const beste = {};
  if (!labels.length) return { vondsten: [], beste };
  await laadGliner(variant);
  const woorden = woordenVan(tekst), uit = [];
  for (let i = 0; i < woorden.length; i += 200) {
    setStatus(`GLiNER zoekt: woord ${i + 1} tot ${Math.min(i + 200, woorden.length)} van ${woorden.length}…`); setProgress(i / woorden.length);
    uit.push(...(await glinerStuk(tekst, woorden.slice(i, i + 200), labels, drempel, beste)));
  }
  return { vondsten: uit, beste };
}

// Engelse labels: het model is meertalig in de tekst, maar leerde zijn labels in het Engels.
export const STANDAARD_LABELS = "person, organization, street address, date of birth, case number";
export const leesLabels = (t) => (t ?? "").split(/[,;\n]/).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 25);
