// Taal van de interface: Nederlands (bron) of Engels.
// Keuze in volgorde: ?lang=en|nl in de adresbalk, eerder gekozen (localStorage), taal van de browser.
// Vertalen in HTML: data-i18n="sleutel" (tekst), data-i18n-attr="placeholder:sleutel,title:sleutel" (attributen).
// Het Nederlands staat in de HTML zelf; EN haalt de tekst uit het woordenboek hieronder. Ontbreekt een sleutel,
// dan blijft het Nederlands staan. Blokken met data-taal="nl" of "en" worden per taal getoond of verborgen.
import { EN, WOORDEN } from "./i18n-en.js";

const SLEUTEL = "hummingbees-taal";
const uitUrl = new URLSearchParams(location.search).get("lang");
const bewaard = (() => { try { return localStorage.getItem(SLEUTEL); } catch { return null; } })();
const browser = (navigator.languages?.[0] ?? navigator.language ?? "nl").toLowerCase();

export let taal = ["nl", "en"].includes(uitUrl) ? uitUrl : ["nl", "en"].includes(bewaard) ? bewaard : browser.startsWith("nl") ? "nl" : "en";

/** Kiest tussen een Nederlandse en een Engelse tekst, voor zinnen in de code (met ${…} erin). */
export const tl = (nl, en) => (taal === "en" ? en : nl);

/** Korte vaste woorden (tabelkoppen, labels): het Nederlands is de sleutel. */
export const w = (nl) => (taal === "en" ? WOORDEN[nl] ?? nl : nl);

/** Vertaalt een sleutel; `nl` is de Nederlandse tekst, die ook terugkomt als er geen Engels is. */
export function t(sleutel, nl) { return taal === "en" && EN[sleutel] != null ? EN[sleutel] : nl; }

const NL = new WeakMap();        // originele Nederlandse tekst per element, om terug te kunnen schakelen
const NL_ATTR = new WeakMap();   // idem voor attributen

export function vertaal(root = document) {
  document.documentElement.lang = taal;
  for (const el of root.querySelectorAll("[data-i18n]")) {
    if (!NL.has(el)) NL.set(el, el.innerHTML);
    el.innerHTML = taal === "en" && EN[el.dataset.i18n] != null ? EN[el.dataset.i18n] : NL.get(el);
  }
  for (const el of root.querySelectorAll("[data-i18n-attr]")) {
    for (const paar of el.dataset.i18nAttr.split(",")) {
      const [attr, sleutel] = paar.split(":").map((s) => s.trim());
      if (!NL_ATTR.has(el)) NL_ATTR.set(el, {});
      const orig = NL_ATTR.get(el);
      if (!(attr in orig)) orig[attr] = el.getAttribute(attr) ?? "";
      el.setAttribute(attr, taal === "en" && EN[sleutel] != null ? EN[sleutel] : orig[attr]);
    }
  }
  for (const el of root.querySelectorAll("[data-taal]")) el.hidden = el.dataset.taal !== taal;
  const knop = document.getElementById("taal");
  if (knop) { knop.textContent = taal === "en" ? "NL" : "EN"; knop.setAttribute("aria-label", taal === "en" ? "Nederlands" : "English"); }
}

export function zetTaal(nieuw) {
  taal = nieuw;
  try { localStorage.setItem(SLEUTEL, nieuw); } catch {}
  // ?lang= in de adresbalk zou de keuze na herladen terugdraaien: meeveranderen.
  const u = new URL(location.href); if (u.searchParams.has("lang")) { u.searchParams.set("lang", nieuw); history.replaceState(history.state, "", u); }
  vertaal();
  dispatchEvent(new CustomEvent("taal", { detail: nieuw }));
}

export function startTaal() {
  vertaal();
  document.getElementById("taal")?.addEventListener("click", () => zetTaal(taal === "en" ? "nl" : "en"));
}
