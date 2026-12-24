import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Gebouwd door Nix (pakketten/antbench-web/default.nix) naar dist/, dat Caddy
// op hummingbees.eu in de wortel serveert (modules/antbench.nix). De wasm-kernen
// van Desert Ant en het Tongue-model komen uit node_modules via public/, zodat
// niets van een CDN hoeft te komen.
// Met deze twee headers staat de browser gedeeld geheugen toe en rekenen de modellen op meer dan één kern. Caddy zet ze
// op de site zelf (modules/antbench.nix); hier voor ontwikkelen en nakijken, zodat het gedrag gelijk is.
const isolatie = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };

export default defineConfig({
  base: "/",
  // Versie uit package.json; zichtbaar in de voettekst en in rapporten/notulen.
  // Bump hem in elke PR die de app verandert.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // Versie in het pad van onze kopie van de motor; zie scripts/ant-web.mjs en antOpties() in ui.js.
    __ANT_WEB_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL("./node_modules/@desert-ant-labs/ant-web/package.json", import.meta.url), "utf8")).version),
    // Versie van de Desert Ant-pakketten zoals geïnstalleerd; staat op de voorpagina en in de voettekst van AntBench.
    __DA_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL("./node_modules/@desert-ant-labs/core/package.json", import.meta.url), "utf8")).version),
  },
  // De workers van de pakketten laden zelf modules; dat vraagt ES-modules.
  worker: { format: "es" },
  server: { headers: isolatie },
  preview: { headers: isolatie },
  build: {
    outDir: "dist", emptyOutDir: true, target: "es2022",
    // Vijf pagina's: de voorpagina, AntBench (antbench/), nieuws (nieuws/), de studio met de korf (ketting/) en de privacyverklaring.
    rollupOptions: { input: { main: "index.html", antbench: "antbench/index.html", nieuws: "nieuws/index.html", ketting: "ketting/index.html", privacy: "privacy/index.html" } },
  },
});
