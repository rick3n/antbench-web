// Audio-tabblad: opnemen of bestand → Voz, Who, Ear, Clear. Alles blijft in de browser.
import { $, run, showResult, table, setStatus, setProgress } from "./ui.js";
import { model, voz, leesOpname, toWav, fmt } from "./engine.js";
import { uitgepakt } from "./opname.js";
import { integratedLufs } from "./loudness.js";
import { tl, w, taal } from "./i18n.js";

let opname = null;                         // de huidige invoer; pas uitgepakt als een model de samples nodig heeft
let recorder = null, chunks = [];


const actions = {
  voz: async () => {
    const r = await voz(opname, { onProgress: setProgress });
    const node = document.createDocumentFragment();
    node.append(r.text || tl("(geen spraak gevonden)", "(no speech found)"), document.createElement("hr"));
    node.append(table([[w("Duur"), fmt(r.duration)], [w("Verwerkt in"), `${r.processingTime.toFixed(1)} s`], [w("Realtime-factor"), `${r.realtimeFactor.toFixed(0)}×`], [w("Woorden"), r.words.length]]));
    showResult(r.text, node);
  },
  who: async () => {
    const { samples, sampleRate } = await uitgepakt(opname);
    const d = await (await model("who")).diarize({ samples, sampleRate });
    const lines = d.turns.map((t) => `Spreker ${t.speaker + 1}  ${fmt(t.start)}–${fmt(t.end)}`);
    showResult(lines.join("\n"), table([[w("Sprekers"), d.speakerCount], [w("Beurten"), d.turns.length], ...d.turns.slice(0, 40).map((t) => [`${fmt(t.start)}–${fmt(t.end)}`, `${w("Spreker")} ${t.speaker + 1}`])]));
  },
  ear: async () => {
    const { samples, sampleRate } = await uitgepakt(opname);
    const d = await (await model("ear")).identify(samples, sampleRate);
    showResult(tl(`Gesproken taal: ${d.language ?? "onbekend"}`, `Spoken language: ${d.language ?? "unknown"}`), table([[w("Taal"), d.language ?? w("onbekend")], [w("Betrouwbaar"), d.isReliable ? w("ja") : w("nee")], ...d.candidates.slice(0, 4).map((c) => [c.language, c.probability])]));
  },
  clear: async () => {
    const { samples, sampleRate } = await uitgepakt(opname);
    const r = await (await model("clear")).enhance(samples, sampleRate, { targetLUFS: -16, maxGainDB: 40 });
    const wav = toWav(r.samples, r.sampleRate);
    const out = $("audio-out"); out.src = URL.createObjectURL(wav); out.style.display = "";
    showResult(tl("Opgeschoonde opname staat onder de knoppen.", "The cleaned recording is below the buttons."),
      table([[w("Duur"), fmt(r.durationSec)], [w("Verwerkt in"), `${r.processingSec.toFixed(1)} s`],
             [w("Loudness opname"), r.measuredLUFS == null ? "–" : `${r.measuredLUFS.toFixed(1)} LUFS`],
             [w("Loudness na Clear"), (() => { const l = integratedLufs(r.samples, r.sampleRate); return l == null ? "–" : `${l.toFixed(1)} LUFS`; })()],
             [w("Uit"), `${r.sampleRate} Hz mono`]]),
      wav, "antbench-clear.wav");
  },
  uhm: async () => {
    const { samples, sampleRate } = await uitgepakt(opname);
    const r = await (await model("uhm")).detect(samples, sampleRate);
    const perMin = r.audioDuration ? (r.fillers.length / (r.audioDuration / 60)).toFixed(1) : "–";
    showResult(tl(`${r.fillers.length} stopwoordjes in ${fmt(r.audioDuration)}`, `${r.fillers.length} filler words in ${fmt(r.audioDuration)}`), table([[w("Stopwoordjes"), r.fillers.length], [w("Per minuut"), perMin], ...r.fillers.slice(0, 40).map((f) => [`${fmt(f.start)} (${(f.end - f.start).toFixed(2)} s)`, f.confidence])]));
  },
};
const labels = { voz: w("Voz (transcriptie)"), who: w("Who (sprekers)"), ear: w("Ear (taal)"), clear: w("Clear (opschonen)"), uhm: w("Uhm (stopwoordjes)") };
for (const b of document.querySelectorAll("#tab-audio button.run"))
  b.onclick = () => { if (!opname) return setStatus(tl("Eerst opnemen of een bestand kiezen.", "First record or choose a file.")); run(labels[b.dataset.model], actions[b.dataset.model]); };

// --- Invoer ---------------------------------------------------------------------

async function setAudio(blob, label) {
  opname = await leesOpname(blob);
  const a = $("audio-in"); a.src = URL.createObjectURL(blob); a.style.display = "";
  $("audio-info").textContent = `${label} · ${fmt(opname.duration)}${opname.sampleRate ? ` · ${opname.sampleRate} Hz` : ""}`;
  $("audio-out").style.display = "none";
}

$("audio-pick").onclick = () => $("audio-file").click();
$("audio-file").onchange = async (ev) => {
  const f = ev.target.files?.[0]; if (!f) return;
  try { await setAudio(f, f.name); setStatus(tl("Audio geladen.", "Audio loaded.")); } catch (e) { setStatus(tl(`Audio lezen mislukt: ${e.message}`, `Reading the audio failed: ${e.message}`)); }
  ev.target.value = "";
};

$("rec").onclick = async () => {
  const btn = $("rec");
  if (recorder?.state === "recording") { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = []; recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      btn.textContent = w("● Opnemen"); btn.classList.remove("rec");
      await setAudio(new Blob(chunks, { type: recorder.mimeType }), w("opname"));
      setStatus(tl("Opname klaar. Kies een model.", "Recording done. Choose a model."));
    };
    recorder.start(); btn.textContent = "■ Stop"; btn.classList.add("rec"); setStatus(tl("Opnemen… tik op Stop als je klaar bent.", "Recording… tap Stop when you are done."));
  } catch (e) { setStatus(tl(`Microfoon niet beschikbaar: ${e.message}`, `Microphone not available: ${e.message}`)); }
};

