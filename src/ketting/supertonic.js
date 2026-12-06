// Supertonic 3 (Supertone): voorlezen in de browser, 31 talen waaronder Nederlands. Het model heeft tien stemmen;
// na de proef van Rick (6 dec 2026) blijven vrouw 5, man 1 en man 5 over, met een internationale naam.
//
// De rekenstappen volgen het web-voorbeeld van supertone-inc/supertonic (web/helper.js, MIT-licentie,
// Copyright (c) Supertone Inc.), hier ingekort en met platte Float32Arrays in plaats van geneste lijsten.
// Het model zelf (ONNX, ±400 MB) staat onder de OpenRAIL-M-licentie en komt bij het eerste gebruik van
// Hugging Face; de service worker bewaart het daarna in de modelcache. Vastgezet op een revisie, zodat
// een wijziging daar niet ongemerkt hier binnenkomt.
// ui.js pas bij gebruik laden: zo zijn de teksthulpjes hieronder zonder browser te testen.
let setStatus = () => {}, setProgress = () => {};

const REVISIE = "aafc6e32416a594460b32413efc49d7fe4ce6d46";
const BRON = `https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/${REVISIE}`;
export const SUPERTONIC_NAMEN = { F5: "Emma", M1: "Lucas", M5: "Noah" };
export const SUPERTONIC_STEMMEN = Object.keys(SUPERTONIC_NAMEN);

let motor = null;   // { ort, cfg, indexer, dp, enc, vec, voc, aanbieder }
const stijlen = {};

async function laad() {
  if (motor) return motor;
  const ui = await import("../ui.js"); ({ setStatus, setProgress } = ui);
  const ort = await import("onnxruntime-web");
  ort.env.wasm.wasmPaths = `${ui.BASE}ort/`;
  const json = async (pad) => { const r = await fetch(`${BRON}/${pad}`); if (!r.ok) throw new Error(`Supertonic: ${pad} niet te halen (HTTP ${r.status})`); return r.json(); };
  setStatus("Stem laden (Supertonic 3, ±400 MB bij het eerste gebruik)…");
  const [cfg, indexer] = await Promise.all([json("onnx/tts.json"), json("onnx/unicode_indexer.json")]);
  const delen = ["duration_predictor", "text_encoder", "vector_estimator", "vocoder"];
  // Eerst de bestanden binnenhalen (met voortgang), dan pas sessies maken. WebGPU als dat er is, anders de processor.
  const bytes = [];
  for (const [i, d] of delen.entries()) {
    setStatus(`Stem laden (Supertonic 3): deel ${i + 1} van ${delen.length}…`);
    const r = await fetch(`${BRON}/onnx/${d}.onnx`);
    if (!r.ok) throw new Error(`Supertonic: ${d}.onnx niet te halen (HTTP ${r.status})`);
    const totaal = +r.headers.get("content-length") || 0, lezer = r.body.getReader(), stukken = []; let binnen = 0;
    for (;;) { const { done, value } = await lezer.read(); if (done) break; stukken.push(value); binnen += value.length; if (totaal) setProgress((i + binnen / totaal) / delen.length); }
    const b = new Uint8Array(binnen); let o = 0; for (const s of stukken) { b.set(s, o); o += s.length; } bytes.push(b);
  }
  const gpu = !!(await navigator.gpu?.requestAdapter().catch(() => null));
  const maak = (aanbieder) => Promise.all(bytes.map((b) => ort.InferenceSession.create(b, { executionProviders: [aanbieder], graphOptimizationLevel: "all" })));
  let sessies, aanbieder = gpu ? "webgpu" : "wasm";
  try { sessies = await maak(aanbieder); } catch (e) { if (aanbieder === "wasm") throw e; console.warn("Supertonic op WebGPU mislukt, verder op de processor", e); aanbieder = "wasm"; sessies = await maak(aanbieder); }
  const [dp, enc, vec, voc] = sessies;
  return (motor = { ort, cfg, indexer, dp, enc, vec, voc, aanbieder });
}

async function stijl(naam) {
  if (stijlen[naam]) return stijlen[naam];
  const { ort } = motor, r = await fetch(`${BRON}/voice_styles/${naam}.json`);
  if (!r.ok) throw new Error(`Supertonic: stem ${naam} niet te halen (HTTP ${r.status})`);
  const s = await r.json();
  const t = (x) => new ort.Tensor("float32", Float32Array.from(x.data.flat(Infinity)), x.dims);
  return (stijlen[naam] = { ttl: t(s.style_ttl), dp: t(s.style_dp) });
}

/** Tekst schoonmaken zoals het voorbeeld van Supertone doet, en in de taaltags zetten. */
export function voorbereid(tekst, taal = "nl") {
  let t = tekst.normalize("NFKD").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "");
  const vervang = { "–": "-", "‑": "-", "—": "-", _: " ", "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'", "´": "'", "`": "'", "[": " ", "]": " ", "|": " ", "/": " ", "#": " ", "*": " ", ">": " ", "→": " ", "←": " ", "@": " at " };
  for (const [k, v] of Object.entries(vervang)) t = t.replaceAll(k, v);
  t = t.replace(/[♥☆♡©\\]/g, "").replace(/ ([,.!?;:'])/g, "$1").replace(/"{2,}/g, '"').replace(/'{2,}/g, "'").replace(/\s+/g, " ").trim();
  if (!/[.!?;:,'")\]}…»]$/.test(t)) t += ".";
  return `<${taal}>${t}</${taal}>`;
}

/** Zinnen samenvoegen tot stukken van hooguit `max` tekens (het model leest korte stukken het best). */
export function stukjes(tekst, max = 300) {
  const uit = [];
  for (const alinea of tekst.trim().split(/\n\s*\n+/).map((a) => a.trim()).filter(Boolean)) {
    let nu = "";
    for (const zin of alinea.split(/(?<!\b(?:dhr|mevr|mr|dr|drs|ir|ing|prof|bijv|o\.a|m\.b\.t|t\.a\.v|etc|nr|ca|blz)\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/i)) {
      if (nu && nu.length + zin.length + 1 > max) { uit.push(nu); nu = zin; } else nu = nu ? `${nu} ${zin}` : zin;
    }
    if (nu) uit.push(nu);
  }
  return uit;
}

function ruis(n) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u1 = Math.max(1e-4, Math.random()), u2 = Math.random(); x[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); }
  return x;
}

async function spreekStuk(tekst, s, { stappen, snelheid }) {
  const { ort, cfg, indexer, dp, enc, vec, voc } = motor, T = ort.Tensor;
  const p = voorbereid(tekst), L = [...p].length, ids = new BigInt64Array(L);
  let j = 0; for (const ch of p) { const c = ch.codePointAt(0); ids[j++] = BigInt(c < indexer.length ? indexer[c] : -1); }
  const tIds = new T("int64", ids, [1, L]), tMask = new T("float32", new Float32Array(L).fill(1), [1, 1, L]);
  const duur = (await dp.run({ text_ids: tIds, style_dp: s.dp, text_mask: tMask })).duration.data[0] / snelheid;
  const emb = (await enc.run({ text_ids: tIds, style_ttl: s.ttl, text_mask: tMask })).text_emb;
  const sr = cfg.ae.sample_rate, blok = cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor, dim = cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor;
  const n = Math.max(1, Math.ceil(Math.floor(duur * sr) / blok));
  let xt = ruis(dim * n);
  const lMask = new T("float32", new Float32Array(n).fill(1), [1, 1, n]), totaal = new T("float32", new Float32Array([stappen]), [1]);
  for (let st = 0; st < stappen; st++) {
    const r = await vec.run({ noisy_latent: new T("float32", xt, [1, dim, n]), text_emb: emb, style_ttl: s.ttl, latent_mask: lMask, text_mask: tMask, current_step: new T("float32", new Float32Array([st]), [1]), total_step: totaal });
    xt = Float32Array.from(r.denoised_latent.data);
  }
  const wav = (await voc.run({ latent: new T("float32", xt, [1, dim, n]) })).wav_tts.data;
  return { wav: wav.subarray(0, Math.min(wav.length, Math.floor(duur * sr))), sr };
}

function wavBestand(stukken, sr) {
  const n = stukken.reduce((s, x) => s + x.length, 0), buf = new ArrayBuffer(44 + 2 * n), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + 2 * n, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, 2 * n, true);
  let o = 44; for (const s of stukken) for (let i = 0; i < s.length; i++, o += 2) v.setInt16(o, Math.round(Math.max(-1, Math.min(1, s[i])) * 32767), true);
  return new Blob([buf], { type: "audio/wav" });
}

/** Leest de tekst voor met Supertonic 3 en geeft een wav-bestand terug. */
export async function supertonic(tekst, stem = "F1", { stappen = 8, snelheid = 1.05, stilte = 0.3 } = {}) {
  await laad();
  const s = await stijl(stem), delen = stukjes(tekst), uit = [];
  if (!delen.length) throw new Error("er is geen tekst om voor te lezen");
  let sr = 44100;
  for (const [i, d] of delen.entries()) {
    setStatus(`Voorlezen met Supertonic 3 (${motor.aanbieder === "webgpu" ? "grafische kaart" : "processor"}): stuk ${i + 1} van ${delen.length}…`); setProgress(i / delen.length);
    const r = await spreekStuk(d, s, { stappen, snelheid }); sr = r.sr;
    if (uit.length) uit.push(new Float32Array(Math.floor(stilte * sr)));
    uit.push(r.wav);
  }
  return wavBestand(uit, sr);
}
