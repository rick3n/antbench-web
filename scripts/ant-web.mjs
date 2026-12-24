// Zet een kopie van @desert-ant-labs/ant-web (de motor van de Desert Ant-modellen) in public/ant-web/<versie>/.
//
// De motor draait in een eigen Web Worker, die zijn wasm-kernen en hulpbestanden met relatieve paden zoekt. Vite
// verplaatst bestanden en breekt dat; daarom serveren we de map zoals npm hem installeert en geven we dat adres mee
// als `assetsUrl` (zie engine.js). De versie staat in het pad: de bestanden mogen een jaar in de cache blijven, en
// een nieuwe versie komt dan vanzelf op een nieuw adres.
//
// Harde koppelingen in plaats van kopieën: het gaat om ruim 280 MB en de bouwschijf was al eens vol (3n-infra PR #110).
import { copyFileSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const wortel = join(dirname(fileURLToPath(import.meta.url)), "..");
const bron = join(wortel, "node_modules/@desert-ant-labs/ant-web");
const { version } = JSON.parse(readFileSync(join(bron, "package.json"), "utf8"));
const doel = join(wortel, "public/ant-web", version);
// Kernen (±10 MB per stuk, twee uitvoeringen) van modellen die deze app niet gebruikt.
const ONGEBRUIKT = /^(bridge-|runtime-)?(align|groove)\.(js|wasm)$/;

rmSync(join(wortel, "public/ant-web"), { recursive: true, force: true });
let aantal = 0;
function koppel(van, naar) {
  mkdirSync(naar, { recursive: true });
  for (const e of readdirSync(van, { withFileTypes: true })) {
    const a = join(van, e.name), b = join(naar, e.name);
    if (e.isDirectory()) { koppel(a, b); continue; }
    if (ONGEBRUIKT.test(e.name)) continue;
    try { linkSync(a, b); } catch { copyFileSync(a, b); }
    aantal++;
  }
}
for (const map of ["src", "builds"]) koppel(join(bron, map), join(doel, map));
for (const naam of ["LICENSE.md", "THIRD_PARTY_NOTICES.md"]) copyFileSync(join(bron, naam), join(doel, naam));
console.log(`ant-web ${version}: ${aantal} bestanden in public/ant-web/${version}/`);
