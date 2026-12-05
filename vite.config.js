import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Gebouwd door Nix (pakketten/antbench-web/default.nix) naar dist/, dat Caddy
// op hummingbees.eu in de wortel serveert (modules/antbench.nix). De LiteRT-
// wasm-bestanden en het Tongue-model komen uit node_modules via public/, zodat
// niets van een CDN hoeft te komen.
export default defineConfig({
  base: "/",
  // Versie uit package.json; zichtbaar in de voettekst en in rapporten/notulen.
  // Bump hem in elke PR die de app verandert.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // De Voz-worker (src/voz-worker.js) laadt zijn model met dynamische imports; dat vraagt ES-modules.
  worker: { format: "es" },
  build: {
    outDir: "dist", emptyOutDir: true, target: "es2022",
    // Vier pagina's: de app zelf, de menukaart (werkbank/), de ketting (ketting/) en de privacyverklaring.
    rollupOptions: { input: { main: "index.html", werkbank: "werkbank/index.html", ketting: "ketting/index.html", privacy: "privacy/index.html" } },
  },
});
