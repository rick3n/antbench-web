// AntBench (web): alle browser-geschikte modellen van Desert Ant Labs, per
// modaliteit een tabblad. Inference draait lokaal (WebAssembly + LiteRT.js,
// Voz op ONNX Runtime Web); de server levert alleen statische bestanden.
import { $, BASE, VERSION } from "./ui.js";
import { tl } from "./i18n.js";

$("da-versie").textContent = __DA_VERSION__;
$("rt").textContent = `${VERSION} · ${navigator.gpu ? tl("WebGPU beschikbaar", "WebGPU available") : "WASM (CPU)"}`;
import "./tekst.js";
import "./audio.js";
import "./beeld.js";
import "./tekenen.js";
import "./project.js";
import "./vergadering.js";


if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {});
// Taal wisselen: de labels van de modellen liggen vast bij het laden, dus herladen (het tabblad staat in de adresbalk).
addEventListener("taal", () => location.reload());
