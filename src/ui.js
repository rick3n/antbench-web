// Gedeelde UI-staat: status, voortgang, resultaatvak, kopiëren/delen/downloaden.

import { spoor } from "./spoor.js";
import { tl, w, taal } from "./i18n.js";
export const BASE = import.meta.env.BASE_URL;

// Geluidsbestanden kiezen. Op iPhone en iPad maakt de bestandskiezer een m4a grijs als het invoerveld alleen
// "audio/*" toestaat (gemeld vanaf een iPhone, iOS 26.5). Daar halen we de beperking weg: de kiezer laat dan alles
// kiezen en de pagina kijkt zelf of het bestand bruikbaar is. Elders noemen we de gangbare soorten bij naam.
const APPLE = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const GELUID = ".m4a,.mp3,.wav,.aac,.caf,.flac,.ogg,.opus,.mp4,.mov,.webm,.3gp,audio/x-m4a,audio/mp4,audio/m4a";
for (const el of document.querySelectorAll('input[type="file"][accept*="audio/"]')) { if (APPLE) el.removeAttribute("accept"); else el.accept += `,${GELUID}`; }   // "/antbench/"
export const VERSION = `AntBench v${__APP_VERSION__}`;
export const $ = (id) => document.getElementById(id);

const status = $("status"), progress = $("progress"), result = $("result"), actions = $("resultActions");
let busy = false, lastText = "", lastBlob = null, lastName = "";

/**
 * Na een nieuwe uitrol bestaan de programmadelen van de vorige versie niet meer op de server. Een pagina die nog
 * openstond, krijgt dan bij het laden van een model "Failed to fetch dynamically imported module". Herkenbaar aan
 * de tekst van de fout (per browser anders).
 */
export const verouderd = (e) => /dynamically imported module|module script failed|importing a module script|error loading dynamically/i.test(String(e?.message ?? e));
export const VEROUDERD_TEKST = tl("Er staat een nieuwe versie van de app klaar en deze pagina is van de vorige. Ververs de pagina en start opnieuw.", "A new version of the app is ready and this page is from the previous one. Refresh the page and start again.");
export function setStatus(t) { if (status) status.textContent = t; }
export function setProgress(f) { if (progress) progress.value = f; }
export function isBusy() { return busy; }

export function setBusy(b) {
  busy = b;
  for (const el of document.querySelectorAll("button.run, #rec, #verg-rec")) el.disabled = b;
  const vg = document.getElementById("verg-go"); if (vg && !b) vg.disabled = !document.getElementById("verg-audio")?.src;
  progress?.classList.toggle("on", b);
  if (!b && progress) progress.value = 0;
}

/** Toon een resultaat. `text` is wat gekopieerd/gedeeld wordt; `node` (optioneel) de weergave. */
export function showResult(text, node = null, blob = null, name = "") {
  lastText = text; lastBlob = blob; lastName = name;
  result.replaceChildren(node ?? document.createTextNode(text));
  result.classList.add("on");
  actions.style.display = "flex";
  const dl = $("download");
  if (blob) { dl.href = URL.createObjectURL(blob); dl.download = name; dl.style.display = ""; }
  else dl.style.display = "none";
}
export function clearResult() {
  result.classList.remove("on"); actions.style.display = "none"; lastText = ""; lastBlob = null;
}

/** [LABEL_n]-placeholders gemarkeerd; verder letterlijke tekst, geen HTML. */
export function highlightPlaceholders(text) {
  const frag = document.createDocumentFragment(), re = /\[[A-Z_]+_\d+]/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    frag.append(text.slice(last, m.index));
    const mark = document.createElement("mark"); mark.textContent = m[0]; frag.append(mark);
    last = m.index + m[0].length;
  }
  frag.append(text.slice(last));
  return frag;
}

/** Tabel van label → waarde, met een balkje voor getallen 0..1. */
export function table(rows) {
  const t = document.createElement("table");
  for (const [k, v] of rows) {
    const tr = t.insertRow(); tr.insertCell().textContent = k;
    const td = tr.insertCell();
    if (typeof v === "number" && v >= 0 && v <= 1 && !Number.isInteger(v)) {
      const bar = document.createElement("span"); bar.className = "bar";
      bar.style.width = `${Math.round(v * 120)}px`;
      td.append(bar, ` ${(v * 100).toFixed(0)}%`);
    } else td.textContent = String(v);
  }
  return t;
}

// --- Netwerkbewijs ----------------------------------------------------------------
// De service worker meldt elk verzoek dat hij ziet (ook vanuit workers) als "net"
// of "cache". Zolang hij de pagina nog niet bestuurt (allereerste bezoek) valt
// Resource Timing in als bron. Per run tellen we wat erbij kwam: bij de eerste
// run het model van huggingface.co, daarna hoort het nul te zijn.
performance.setResourceTimingBufferSize?.(10000);
const swLog = [];   // { t, type, url } uit de service worker
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.type === "gewist") { setStatus(tl("Modelcache gewist.", "Model cache cleared.")); cacheInfo(); }
  else if (e.data?.type === "net" && (e.data.ok === false || e.data.status >= 400)) { spoor(`netwerk: ${e.data.ok === false ? "mislukt" : `HTTP ${e.data.status}`} ${String(e.data.url).replace(/^https?:\/\//, "").slice(0, 120)}`); meld(e.data); }
  else if (e.data?.type === "net" || e.data?.type === "cache") meld(e.data);
});
const volgers = new Set();
function meld(d) { const x = { t: performance.now(), type: d.type, url: d.url, ok: d.ok !== false && !(d.status >= 400), bytes: d.bytes ?? 0 }; swLog.push(x); for (const f of volgers) f(x); }
// Zonder service worker (allereerste bezoek, of een browser zonder) kijken we mee via Resource Timing. Daar ziet
// een cachetreffer eruit als 0 bytes over de lijn bij een niet-lege inhoud; bij andere sites zonder
// Timing-Allow-Origin is dat niet te zien en tellen we het als opgehaald.
try {
  new PerformanceObserver((l) => { if (navigator.serviceWorker?.controller) return;
    for (const e of l.getEntries()) { const cache = e.transferSize === 0 && e.decodedBodySize > 0;
      const x = { t: e.startTime, type: cache ? "cache" : "net", url: e.name, ok: true, bytes: e.decodedBodySize || e.encodedBodySize || 0 }; for (const f of volgers) f(x); } }).observe({ type: "resource", buffered: false });
} catch {}

const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} kB` : b ? `${b} B` : "");
/**
 * Live meekijken met het netwerk tijdens een run: per site hoeveel bestanden er opgehaald zijn en hoeveel uit de
 * modelcache kwamen, met het laatste bestand eronder. Elke site staat er bij naam, zodat je ziet wie er
 * meekijkt; als de modellen later van een eigen server komen, staat die er gewoon tussen.
 * Geeft een functie terug die het meekijken stopt (het overzicht blijft staan).
 */
export function volgNetwerk(el) {
  if (!el) return () => {};
  const per = new Map(); let laatste = "", gepland = false;
  const teken = () => {
    gepland = false;
    const rijen = [...per].sort((a, b) => b[1].bytes - a[1].bytes).map(([h, n]) => {
      const li = document.createElement("li"), b = document.createElement("b"); b.textContent = h;
      const delen = [n.net && tl(`${n.net} opgehaald`, `${n.net} fetched`) + (n.netB ? ` (${mb(n.netB)})` : ""),
        n.cache && tl(`${n.cache} uit cache`, `${n.cache} from cache`) + (n.cacheB ? ` (${mb(n.cacheB)})` : ""),
        n.mis && tl(`${n.mis} mislukt`, `${n.mis} failed`)].filter(Boolean);
      li.append(b, ` ${delen.join(" · ")}`); if (n.mis) li.className = "mis"; else if (!n.net) li.className = "cache";
      return li;
    });
    const ul = document.createElement("ul"); ul.append(...rijen);
    const p = document.createElement("div"); p.className = "laatste"; p.textContent = laatste;
    el.replaceChildren(ul, p); el.hidden = !per.size;
  };
  const f = (x) => {
    let u; try { u = new URL(x.url); } catch { return; }
    const h = u.origin === location.origin ? tl("deze site", "this site") : u.hostname;
    const n = per.get(h) ?? { net: 0, cache: 0, mis: 0, netB: 0, cacheB: 0, bytes: 0 }; per.set(h, n);
    if (x.type === "cache") { n.cache++; n.cacheB += x.bytes; } else if (x.ok) { n.net++; n.netB += x.bytes; } else n.mis++;
    n.bytes += x.bytes;
    const naam = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? u.hostname).slice(0, 60);
    laatste = `${x.type === "cache" ? tl("uit cache", "from cache") : x.ok ? tl("opgehaald", "fetched") : tl("mislukt", "failed")}: ${h === u.hostname ? `${h} · ` : ""}${naam}${x.bytes ? ` (${mb(x.bytes)})` : ""}`;
    if (!gepland) { gepland = true; requestAnimationFrame(teken); }
  };
  el.replaceChildren(); el.hidden = true; volgers.add(f);
  return () => { volgers.delete(f); laatste = ""; teken(); };
}
function hostList(urls) {
  const hosts = new Map();
  for (const u of urls) { try { const h = new URL(u).hostname; if (h !== location.hostname) hosts.set(h, (hosts.get(h) ?? 0) + 1); } catch {} }
  const own = urls.length - [...hosts.values()].reduce((a, b) => a + b, 0);
  const parts = [...hosts].map(([h, n]) => `${h} ×${n}`); if (own) parts.push(tl(`eigen server ×${own}`, `own server ×${own}`));
  return parts.join(", ");
}
/** Netwerk sinds t0: geslaagde verzoeken, mislukte pogingen (offline) en cache-treffers. */
export function netSummary(t0) {
  let urls, failed = [], cached = 0;
  if (navigator.serviceWorker?.controller) {
    const l = swLog.filter((x) => x.t >= t0 - 1), net = l.filter((x) => x.type === "net");
    urls = net.filter((x) => x.ok).map((x) => x.url); failed = net.filter((x) => !x.ok).map((x) => x.url); cached = l.length - net.length;
  } else urls = performance.getEntriesByType("resource").filter((e) => e.startTime >= t0 - 1).map((e) => e.name);
  let text = urls.length ? tl(`${urls.length} netwerkverzoeken (${hostList(urls)})`, `${urls.length} network requests (${hostList(urls)})`) : tl("0 netwerkverzoeken", "0 network requests");
  if (failed.length) text += tl(`, ${failed.length} poging${failed.length > 1 ? "en" : ""} mislukt (${hostList(failed)})`, `, ${failed.length} attempt${failed.length > 1 ? "s" : ""} failed (${hostList(failed)})`);
  if (cached) text += tl(`, ${cached} uit modelcache`, `, ${cached} from model cache`);
  return { total: urls.length, failed: failed.length, failedHosts: hostList(failed), text };
}

// --- Modelcache ------------------------------------------------------------------
// Twee plekken: Cache Storage (service worker) en, sinds SDK 7, de privéopslag van de site (OPFS) waar Desert Ant zijn
// modellen zelf bewaart. "desert-ant-models" is de map van SDK 6.
const DA_MAPPEN = ["desert-ant", "desert-ant-models"];
async function desertAntModellen() {
  try { let n = 0; const map = await (await navigator.storage.getDirectory()).getDirectoryHandle(DA_MAPPEN[0]); for await (const naam of map.keys()) if (/^[0-9a-f]{64}$/.test(naam)) n++; return n; }
  catch { return 0; }   // map bestaat nog niet, of geen OPFS
}
async function wisDesertAnt() {
  const wortel = await navigator.storage?.getDirectory?.().catch(() => null);
  for (const m of DA_MAPPEN) await wortel?.removeEntry(m, { recursive: true }).catch(() => {});
}
async function cacheInfo() {
  const el = $("cache-info"); if (!el) return;
  try {
    const n = (await (await caches.open("antbench-modellen-v1")).keys()).length + await desertAntModellen();
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    el.textContent = tl(`Modelcache: ${n} bestanden, ${est ? `${(est.usage / 1e6).toFixed(0)} MB in gebruik van ${(est.quota / 1e9).toFixed(1)} GB` : "omvang onbekend"}${persisted ? " · beschermd tegen opruimen" : ""}`, `Model cache: ${n} files, ${est ? `${(est.usage / 1e6).toFixed(0)} MB used of ${(est.quota / 1e9).toFixed(1)} GB` : "size unknown"}${persisted ? " · protected from clean-up" : ""}`);
  } catch { el.textContent = tl("Modelcache: niet beschikbaar in deze browser.", "Model cache: not available in this browser."); }
}
if ($("cache-persist")) $("cache-persist").onclick = async () => { const ok = await navigator.storage?.persist?.(); setStatus(ok ? tl("Opslag beschermd: de browser ruimt de modelcache niet vanzelf op.", "Storage protected: the browser will not clear the model cache by itself.") : tl("Browser weigert bescherming (installeer de app of gebruik hem vaker).", "The browser refuses protection (install the app or use it more often).")); cacheInfo(); };
if ($("cache-clear")) $("cache-clear").onclick = async () => { await caches.delete("antbench-modellen-v1"); await wisDesertAnt(); setStatus(tl("Modelcache gewist.", "Model cache cleared.")); cacheInfo(); };
cacheInfo(); navigator.serviceWorker?.ready.then(cacheInfo);
// Stap 1 overleeft herladen (modelcache!), dus onthouden in localStorage.
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const netEl = $("net"), vt = { loaded: lsGet("antbench.vt.loaded") === "1", offline: false };
if (vt.loaded) $("vt-1")?.classList.add("done");
function showOnline() { const on = navigator.onLine; if (netEl) { netEl.textContent = on ? "● online" : "✈ offline"; netEl.classList.toggle("off", !on); } if (!on && vt.loaded) { vt.offline = true; $("vt-2")?.classList.add("done"); } }
window.addEventListener("online", showOnline); window.addEventListener("offline", showOnline); showOnline();
function vliegtuigtest(label, net, ok) {
  if (!ok) return;
  if (navigator.onLine) { vt.loaded = true; lsSet("antbench.vt.loaded", "1"); $("vt-1")?.classList.add("done"); }
  else if (vt.loaded && net.total === 0 && $("vt-verdict")) { $("vt-3").classList.add("done"); const v = $("vt-verdict"); v.className = "small ok"; v.textContent = tl(`✔ Bewezen: "${label}" verwerkt zonder netwerk, offline, ${new Date().toLocaleTimeString("nl-NL")}.${net.failed ? ` De SDK probeerde wel ${net.failedHosts} te bereiken; vliegtuigmodus hield dat tegen.` : ""}`, `✔ Proven: "${label}" processed without network, offline, ${new Date().toLocaleTimeString("en-GB")}.${net.failed ? ` The SDK did try to reach ${net.failedHosts}; airplane mode stopped it.` : ""}`); $("vliegtuig").open = true; }
}

/** Voer een model-actie uit met status, timing en netwerkteller. */
export async function run(label, fn) {
  if (busy) return;
  setBusy(true); setStatus(tl(`${label} bezig…`, `${label} working…`));
  const t0 = performance.now(); performance.clearResourceTimings();
  let ok = false;
  try {
    await fn(); ok = true;
  } catch (e) {
    console.error(e);
    setStatus(verouderd(e) ? VEROUDERD_TEKST : tl(`${label} mislukt: ${e?.message ?? e}`, `${label} failed: ${e?.message ?? e}`));
  } finally { setBusy(false); }
  await new Promise((r) => setTimeout(r, 50));   // late timing-entries binnen laten komen
  const net = netSummary(t0);
  if (ok) setStatus(tl(`${label} klaar in ${((performance.now() - t0) / 1000).toFixed(1)} s · ${net.text}${navigator.onLine ? "" : " · offline"}`, `${label} done in ${((performance.now() - t0) / 1000).toFixed(1)} s · ${net.text}${navigator.onLine ? "" : " · offline"}`));
  vliegtuigtest(label, net, ok); cacheInfo();
}

/** ONNX Runtime klaarzetten (`omgeving` is ort.env): de wasm uit de eigen map, en op iPhone en iPad één rekendraad.
 *  Sinds de site afgeschermd draait (COOP/COEP, voor Desert Ant 7) zou ONNX daar anders meer draden en dus meer geheugen nemen. */
export function ortKlaar(omgeving, map = "ort") {
  omgeving.wasm.wasmPaths = `${BASE}${map}/`;
  if (APPLE) omgeving.wasm.numThreads = 1;
}

/**
 * Laadopties die elk Desert Ant-model deelt. `assetsUrl` wijst naar onze eigen kopie van de motor (scripts/ant-web.mjs);
 * `lowMemory` laat het model minder tegelijk vasthouden. Zonder waarde kiest de SDK zelf: aan op telefoons.
 */
export const antOpties = (zuinig = false) => ({
  assetsUrl: new URL(`${BASE}ant-web/${__ANT_WEB_VERSION__}/`, location.href).href,
  onProgress: (f) => setProgress(f),
  ...(zuinig ? { lowMemory: true } : {}),
});

if ($("copy")) $("copy").onclick = async () => { await navigator.clipboard.writeText(lastText); setStatus(tl("Resultaat gekopieerd.", "Result copied.")); };
if ($("share")) $("share").onclick = async () => {
  const files = lastBlob && navigator.canShare?.({ files: [new File([lastBlob], lastName)] })
    ? [new File([lastBlob], lastName, { type: lastBlob.type })] : undefined;
  if (navigator.share) await navigator.share(files ? { files } : { text: lastText }).catch(() => {});
  else { await navigator.clipboard.writeText(lastText); setStatus(tl("Delen niet beschikbaar; gekopieerd.", "Sharing not available; copied.")); }
};

// Tabbladen
for (const b of document.querySelectorAll("#tabs button")) b.onclick = () => {
  document.querySelectorAll("#tabs button, .tab").forEach((el) => el.classList.remove("on"));
  b.classList.add("on"); $(`tab-${b.dataset.tab}`).classList.add("on"); clearResult();
  location.hash = b.dataset.tab;
};
if (location.hash) document.querySelector(`#tabs button[data-tab="${location.hash.slice(1)}"]`)?.click();

