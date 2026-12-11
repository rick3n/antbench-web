// Gedeeld door alle pagina's: huisstijl, taalknop en themakeuze.
import "./merk.css";
import { startTaal, tl } from "./i18n.js";
startTaal();

// Thema: "" volgt het toestel, "licht" of "donker" is een eigen keuze. Onthouden per browser.
const SLEUTEL = "hummingbees-thema";
const lees = () => { try { const v = localStorage.getItem(SLEUTEL); return v === "licht" || v === "donker" ? v : ""; } catch { return ""; } };
function zetThema(v) {
  if (v) document.documentElement.dataset.thema = v; else delete document.documentElement.dataset.thema;
  const donker = v === "donker" || (!v && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", donker ? "#12162B" : "#1E2340");
}
zetThema(lees());
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => zetThema(lees()));

const taalknop = document.getElementById("taal");
if (taalknop) {
  const groep = document.createElement("span"); groep.className = "merk-knoppen";
  const kies = document.createElement("select"); kies.id = "thema"; kies.className = "taal";
  const vul = () => {
    const nu = lees();
    kies.replaceChildren(...[["", "◐ Auto"], ["licht", "☀ " + tl("Licht", "Light")], ["donker", "☾ " + tl("Donker", "Dark")]].map(([v, naam]) => new Option(naam, v, false, v === nu)));
    kies.setAttribute("aria-label", tl("Thema", "Theme")); kies.title = tl("Thema: licht, donker of zoals het toestel", "Theme: light, dark or as the device");
  };
  vul(); addEventListener("taal", vul);
  kies.onchange = () => { try { kies.value ? localStorage.setItem(SLEUTEL, kies.value) : localStorage.removeItem(SLEUTEL); } catch {} zetThema(kies.value); };
  taalknop.replaceWith(groep); groep.append(kies, taalknop);
}
