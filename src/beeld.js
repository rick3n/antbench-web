// Beeld-tabblad: foto uit camera of bestand → Eye (analyse) en Moderator (NSFW).
import { $, run, showResult, table, setStatus } from "./ui.js";
import { model, imageToPixels, moderation, vervaagGezichten } from "./engine.js";
import { tl, w, taal } from "./i18n.js";

const canvas = $("image-canvas"), ctx = canvas.getContext("2d");
let pixels = null;          // { data, width, height } van de huidige foto

const actions = {
  eye: async () => {
    const a = await (await model("eye")).analyze(pixels);
    const tags = a.tags().slice(0, 12);
    const rows = [[w("Soort"), a.kind ?? "–"], [w("Tags"), tags.join(", ") || "–"]];
    if (a.scores) rows.push([w("Esthetiek"), a.scores.aesthetic], [w("Bewaarder"), a.scores.keeper], [w("Omslag"), a.scores.cover]);
    rows.push([w("Mensen"), a.people?.length ?? 0], [w("Gezichten"), a.faces?.length ?? 0], [w("Dieren"), a.pets?.length ?? 0]);
    if (a.rotation) rows.push([w("Draaien"), `${a.rotation}°`]);
    drawBoxes(a.people ?? [], "#2a7", a.faces ?? [], "#f90");
    showResult(tl(`${a.kind ?? "foto"}: ${tags.join(", ")}`, `${a.kind ?? "photo"}: ${tags.join(", ")}`), table(rows));
  },
  moderator: async () => {
    const m = await (await model("moderator")).analyze(pixels, moderation);
    // score = hoogste regio-score (SDK); isNSFW = score ≥ drempel
    const rows = [[w("NSFW"), tl(`${m.isNSFW ? "JA" : "nee"} (drempel ${moderation.threshold}${moderation.policy === "allowTopless" ? ", bloot bovenlijf toegestaan" : ""})`, `${m.isNSFW ? "YES" : "no"} (threshold ${moderation.threshold}${moderation.policy === "allowTopless" ? ", bare upper body allowed" : ""})`)], [w("Score (= hoogste regio)"), m.score]];
    for (const [k, v] of Object.entries(m.regions ?? {})) rows.push([k, v]);
    showResult(tl(`NSFW: ${m.isNSFW ? "ja" : "nee"} (${(m.score * 100).toFixed(0)}%, drempel ${moderation.threshold})`, `NSFW: ${m.isNSFW ? "yes" : "no"} (${(m.score * 100).toFixed(0)}%, threshold ${moderation.threshold})`), table(rows));
  },
  gezichten: async () => {
    const g = await (await model("gezichten")).faces(pixels.canvas);
    if (!g.length) return showResult(tl("Geen gezichten gevonden.", "No faces found."));
    const r = await vervaagGezichten(pixels.canvas, g);
    ctx.drawImage(r.canvas, 0, 0);
    showResult(tl(`${g.length} ${g.length === 1 ? "gezicht" : "gezichten"} onherkenbaar gemaakt`, `${g.length} ${g.length === 1 ? "face" : "faces"} made unrecognisable`), table([[w("Gezichten"), g.length], ...g.slice(0, 20).map((x, i) => [tl(`gezicht ${i + 1}`, `face ${i + 1}`), x.confidence])]), r.blob, "antbench-gezichten-vervaagd.jpg");
  },
};
const labels = { eye: w("Eye (analyse)"), moderator: w("Moderator (NSFW)"), gezichten: w("Face (gezichten vervagen)") };
$("mod-threshold").onchange = (e) => { moderation.threshold = Number(e.target.value); };
$("mod-topless").onchange = (e) => { moderation.policy = e.target.checked ? "allowTopless" : "standard"; };
for (const b of document.querySelectorAll("#tab-beeld button.run"))
  b.onclick = () => { if (!pixels) return setStatus(tl("Eerst een foto kiezen of maken.", "First choose or take a photo.")); run(labels[b.dataset.model], actions[b.dataset.model]); };

// --- Invoer: bestand of camera (op mobiel opent accept+capture de camera-app) -----

$("image-pick").onclick = () => { const f = $("image-file"); f.removeAttribute("capture"); f.click(); };
$("cam").onclick = () => { const f = $("image-file"); f.setAttribute("capture", "environment"); f.click(); };
$("image-file").onchange = async (ev) => {
  const f = ev.target.files?.[0]; if (!f) return;
  try { await setImage(f); setStatus(tl(`Foto geladen: ${f.name || "camera"} (${pixels.width}×${pixels.height})`, `Photo loaded: ${f.name || "camera"} (${pixels.width}×${pixels.height})`)); }
  catch (e) { setStatus(tl(`Foto lezen mislukt: ${e.message}`, `Reading the photo failed: ${e.message}`)); }
  ev.target.value = "";
};

async function setImage(file) {
  const px = await imageToPixels(file);
  canvas.width = px.width; canvas.height = px.height; ctx.drawImage(px.canvas, 0, 0);
  pixels = { data: px.data, width: px.width, height: px.height, canvas: px.canvas };
  $("image-info").textContent = `${pixels.width}×${pixels.height}`;
}

function drawBoxes(a, colorA, b, colorB) {
  ctx.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
  const draw = (items, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, canvas.width / 300);
    for (const d of items) { const { x, y, width, height } = norm(d.box); ctx.strokeRect(x, y, width, height); }
  };
  draw(a, colorA); draw(b, colorB);
}
// Box-coördinaten kunnen pixels of fracties zijn; schaal fracties naar het canvas.
function norm(box) {
  const f = box.width <= 1 && box.height <= 1 ? { x: canvas.width, y: canvas.height } : { x: 1, y: 1 };
  return { x: box.x * f.x, y: box.y * f.y, width: box.width * f.x, height: box.height * f.y };
}
