// Tekst-tabblad: Redact, Tongue, Emo, Gist. Invoer via typen, bestand of Delen.
import { $, BASE, run, showResult, clearResult, highlightPlaceholders, table, setStatus } from "./ui.js";
import { model, fileToText, TOXIC_NL } from "./engine.js";
import { tl, w, taal } from "./i18n.js";

const input = $("text-input");
const actions = {
  redact: async (text) => {
    const r = await (await model("redact")).redaction(text);
    const node = document.createDocumentFragment();
    node.append(highlightPlaceholders(r.redactedText));
    if (r.items.length) {
      node.append(document.createElement("hr"));
      node.append(table(r.items.map((i) => [i.placeholder, `${i.label} · ${(i.confidence * 100).toFixed(0)}%`])));
    }
    showResult(r.redactedText, node);
  },
  tongue: async (text) => {
    const d = (await model("tongue")).detect(text);
    const top = (d.candidates ?? []).slice(0, 3).map((c) => [c.language, c.probability]);
    showResult(tl(`Taal: ${d.language}`, `Language: ${d.language}`), table([[w("Taal"), d.language], [w("Betrouwbaarheid"), d.reliability ?? (d.isTooCloseToCall ? "tentative" : "confident")], ...top]));
  },
  emo: async (text) => {
    const s = await (await model("emo")).suggestions(text, { limit: 8 });
    showResult(s.map((x) => x.emoji).join(" "), table(s.map((x) => [x.emoji, x.confidence])));
  },
  gist: async (text) => {
    const t = await (await model("gist")).classify(text, { topK: 6 });
    showResult(t.map((x) => x.name).join(", "), table(t.map((x) => [x.name, x.score])));
  },
  toxic: async (text) => {
    const r = await (await model("toxic")).analyze(text);
    const rijen = Object.entries(r.scores).sort((a, b) => b[1] - a[1]).map(([k, v]) => [`${TOXIC_NL[k] ?? k}${r.flagged?.includes(k) ? " ●" : ""}`, v]);
    showResult(r.isToxic ? `${tl("Let op", "Note")}: ${r.content.map((k) => TOXIC_NL[k] ?? k).join(", ")}${r.targets?.length ? ` (${tl("gericht op", "aimed at")}: ${r.targets.map((k) => TOXIC_NL[k] ?? k).join(", ")})` : ""}` : tl("Geen haatdragende taal gevonden", "No hate speech found"),
      table([[w("Oordeel"), r.isToxic ? w("let op") : w("in orde")], ...rijen]));
  },
};

const labels = { redact: w("Redact (PII)"), tongue: w("Tongue (taal)"), emo: w("Emo (emoji)"), gist: w("Gist (onderwerpen)"), toxic: w("Toxic (haatdragend)") };
for (const b of document.querySelectorAll("#tab-tekst button.run"))
  b.onclick = () => { if (input.value.trim()) run(labels[b.dataset.model], () => actions[b.dataset.model](input.value)); };

$("text-pick").onclick = () => $("text-file").click();
$("text-file").onchange = async (ev) => {
  const file = ev.target.files?.[0]; if (!file) return;
  try { input.value = await fileToText(file); setStatus(tl(`Bestand geladen: ${file.name} (${input.value.length} tekens)`, `File loaded: ${file.name} (${input.value.length} characters)`)); }
  catch (e) { setStatus(tl(`Bestand lezen mislukt: ${e.message}`, `Reading the file failed: ${e.message}`)); }
  ev.target.value = "";
};
$("text-clear").onclick = () => { input.value = ""; clearResult(); };


// Tekst via het Delen-menu (PWA share_target, GET).
const q = new URLSearchParams(location.search);
const shared = [q.get("title"), q.get("text"), q.get("url")].filter(Boolean).join("\n");
if (shared) { input.value = shared; setStatus(tl(`Tekst ontvangen via Delen (${shared.length} tekens).`, `Text received via Share (${shared.length} characters).`)); history.replaceState(null, "", location.pathname + location.hash); }
else if (!input.value)
  input.value = "Bel Anna Kovács op 06-12345678 of mail anna@example.nl. IBAN NL91ABNA0417164300, Prinses Beatrixlaan 2, Den Haag.";
