// Het paneel achter ⚙ op een bij: één veld per instelling uit bijopties.js. Kent de korf niet; geeft bij elke
// wijziging alle ingevulde waarden terug en krijgt de schoongemaakte versie terug.
import { tl } from "../i18n.js";

const maak = (tag, eig = {}, ...kind) => { const e = Object.assign(document.createElement(tag), eig); e.append(...kind); return e; };

export function optiePaneel({ titel, schema, waarden, extern, wijzig, sluit, opnieuw }) {
  let nu = { ...(waarden ?? {}) };
  const lijst = maak("div", { className: "velden" });
  const zet = (k, v) => { nu[k] = v; toonWis(wijzig(nu)); };
  const wis = maak("button", { type: "button", textContent: tl("Terug naar standaard", "Back to default") });
  const toonWis = (o) => { wis.disabled = !o; };

  function teken() {
    lijst.replaceChildren(...schema.map((veld, i) => {
      const id = `bijoptie-${i}`, waarde = nu[veld.k] ?? veld.standaard;
      const label = maak("label", { htmlFor: id, textContent: veld.naam }), uitleg = veld.uitleg ? maak("p", { className: "uitleg", id: `${id}-uitleg`, textContent: veld.uitleg }) : "";
      const rij = maak("div", { className: `veld ${veld.soort}` });
      let el;
      if (veld.soort === "keuze") {
        el = maak("select", { id }, ...veld.waarden.map(([w, naam]) => new Option(naam, w)));
        el.value = waarde ?? ""; el.onchange = () => zet(veld.k, el.value);
      } else if (veld.soort === "getal") {
        el = maak("input", { id, type: "number", min: veld.min, max: veld.max, step: veld.stap, value: waarde ?? "", placeholder: veld.standaard ?? tl("standaard", "default") });
        el.oninput = () => zet(veld.k, el.value);
        // Wat buiten de grenzen valt wordt bijgesteld; laat dat ook zien zodra je het veld verlaat.
        el.onchange = () => { if (el.value !== "") el.value = Math.min(veld.max, Math.max(veld.min, Number(el.value))); };
      } else if (veld.soort === "tekst") {
        el = maak(veld.regels > 1 ? "textarea" : "input", { id, maxLength: veld.max, value: waarde ?? "", placeholder: veld.voorbeeld ?? "" });
        if (veld.regels > 1) el.rows = veld.regels; else el.type = "text";
        el.oninput = () => zet(veld.k, el.value);
      } else if (veld.soort === "vink") {
        el = maak("input", { id, type: "checkbox", checked: !!waarde }); el.onchange = () => zet(veld.k, el.checked);
      } else {
        el = maak("div", { id, className: "meer" }); el.setAttribute("role", "group"); el.setAttribute("aria-label", veld.naam);
        const vinkjes = veld.waarden.map(([w, naam]) => { const v = maak("input", { type: "checkbox", value: w, checked: (waarde ?? []).includes(w) }); v.onchange = () => zet(veld.k, vinkjes.filter((x) => x.checked).map((x) => x.value)); return v; });
        el.append(...vinkjes.map((v, j) => maak("label", {}, v, ` ${veld.waarden[j][1]}`)));
        label.removeAttribute("for");
      }
      if (uitleg) el.setAttribute("aria-describedby", uitleg.id);
      rij.append(...(veld.soort === "vink" ? [maak("span", { className: "vinkrij" }, el, " ", label)] : [label, maak("span", { className: "invoer" }, el, veld.eenheid ? ` ${veld.eenheid}` : "")]), uitleg);
      return rij;
    }));
  }
  teken(); toonWis(waarden);
  wis.onclick = () => { nu = {}; toonWis(wijzig(nu)); teken(); };

  const dicht = maak("button", { type: "button", className: "dicht", textContent: "✕", title: tl("Sluiten", "Close") }); dicht.setAttribute("aria-label", dicht.title); dicht.onclick = sluit;
  const weer = maak("button", { type: "button", textContent: tl("Opnieuw vanaf deze bij", "Again from this bee") }); weer.onclick = opnieuw;
  const heeftTekst = schema.some((v) => v.soort === "tekst");
  const noot = maak("p", { className: "small noot", textContent: [
    tl("Geldt alleen voor deze bij in deze korf.", "Applies to this bee in this hive only."),
    heeftTekst ? tl("Wat je hier typt zit ook in de deellink en in het korfbestand: zet er niets in wat een ander niet mag lezen.", "What you type here is also in the share link and the hive file: do not put anything in it that others may not read.") : tl("De instellingen gaan mee in de deellink en in het korfbestand.", "The settings travel along in the share link and the hive file."),
    extern ? tl("Context, aanwijzing en sjabloon gaan met de tekst naar Anthropic; je ziet ze eerst.", "Context, instruction and template go to Anthropic with the text; you see them first.") : "",
  ].filter(Boolean).join(" ") });
  return maak("div", { className: "optiepaneel" }, maak("div", { className: "kop" }, maak("b", { textContent: titel }), dicht), lijst, noot, maak("div", { className: "row" }, wis, weer));
}
