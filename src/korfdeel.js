// De korf als tekst voor in een link (#korf=…), gedeeld door de studio en de voorpagina.
// Per bij: id.rij.kolom.bronnen, met + tussen de bronnen. Daarna mag nog volgen:
//   .h     de bron is zelf gekozen
//   .o…    de eigen instellingen van deze bij, als JSON in base64url (geen punt, komma of plus)
const MAX = 12_000;   // tekens; ruim boven wat de velden samen toelaten, en genoeg om een kwaadaardige link te stoppen
export function inpakOpties(o) {
  if (!o || typeof o !== "object" || Array.isArray(o) || !Object.keys(o).length) return "";
  const b = new TextEncoder().encode(JSON.stringify(o)); let s = ""; for (const x of b) s += String.fromCharCode(x);
  const uit = btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return uit.length <= MAX ? uit : "";
}
/** null als het geen leesbare instellingen zijn. De inhoud is dan nog niet nagekeken: dat doet schoneOpties() per bij. */
export function uitpakOpties(t) {
  if (!t || t.length > MAX) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch { return null; }
}
export const hashVanData = (lijst) =>
  lijst.map((x) => { const o = inpakOpties(x.opties); return `${x.id}.${Number(x.r) || 0}.${Number(x.c) || 0}.${(x.van ?? ["in"]).join("+")}${x.auto === false ? ".h" : ""}${o ? `.o${o}` : ""}`; }).join(",");
export const dataVanHash = (tekst) =>
  (tekst ?? "").split(",").filter(Boolean).map((d) => {
    const [id, r, c, van, ...rest] = d.split("."), o = rest.find((x) => x[0] === "o");
    return { id, r, c, van: (van ?? "in").split(/[+ ]/).filter((v) => v === "in" || /^c\d+$/.test(v)), auto: !rest.includes("h"), opties: o ? uitpakOpties(o.slice(1)) : null };
  });
