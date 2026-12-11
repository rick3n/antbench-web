// De korf als tekst voor in een link (#korf=…), gedeeld door de studio en de voorpagina.
// Per bij: id.rij.kolom.bronnen, met + tussen de bronnen; een h aan het eind betekent "bron zelf gekozen".
export const hashVanData = (lijst) =>
  lijst.map((x) => `${x.id}.${Number(x.r) || 0}.${Number(x.c) || 0}.${(x.van ?? ["in"]).join("+")}${x.auto === false ? ".h" : ""}`).join(",");
