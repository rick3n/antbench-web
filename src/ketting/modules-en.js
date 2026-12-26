// Engelse namen en uitleg van de kralen, groepen en verhalen. Wordt bij het laden over de Nederlandse heen gelegd
// als de interface Engels is (zie pasTaalToe in modules.js). De modellen zelf werken nog in het Nederlands.
export const KRALEN_EN = {
  kolommen: ["Newspaper columns", "Finds the columns on a photo of a newspaper or magazine: a first reading shows where the words are, and the white gutters between them, also on a skewed photo. Put it before Read a scan, which then reads each column separately, left to right, instead of straight across the columns."],
  ocr: ["Read a scan", "Pulls the text out of a photo or scan of a letter or document. Trained on Dutch. Fragments of a neighbouring column and specks at the edge are dropped; hyphenated words are joined again."],
  voz: ["Transcribe", "Speech to text, with a timestamp for every word. 25 languages, detects the language itself. If the speakers are already known, the text is split by speaker."],
  who: ["Speakers", "Who spoke when. If there is already a transcript, it is split by speaker."],
  ear: ["Spoken language", "Which language is being spoken, from the first half minute."],
  uhm: ["Filler words", "Counts the ums and uhs in a recording and shows where they are. Adds a label; audio and text pass through unchanged."],
  knip: ["Cut filler words", "Cuts the ums and uhs out of the recording and delivers a new wav file. Before Transcribe: the transcript is made from the cleaned recording. After Transcribe: the cut follows the word boundaries and the ums also disappear from the text. You choose how strictly to cut at the input. Listen to the result."],
  clear: ["Clean up", "Removes noise and reverb, level to −16 LUFS. For people, not before transcribing (that makes it worse)."],
  gezichten: ["Blur faces", "Finds faces in the photo and makes them unrecognisable (coarse blocks). The edited photo goes on to the next bee. The model only finds where a face is; it does not recognise who it is."],
  eye: ["Describe photo", "Scene, keywords, people, faces, animals, quality. Passes on a short description as text."],
  moderator: ["Fit to share?", "NSFW score per region. Note: a close-up with a lot of skin quickly scores high."],
  tongue: ["Language of the text", "Detects the language and sticks it on the package as a label. The text itself passes through unchanged."],
  gist: ["Topics", "What the text is about, out of 36 topics. Adds a label; the text itself passes through unchanged."],
  redact: ["Mask personal data", "Names, addresses and numbers become codes such as [VOORNAAM-7F3A] (the label is Dutch, as in the iPhone app). Within one document the same name always gets the same code; every document has its own codes. Dutch BSN (checksum), IBAN, licence plate, postcode, date, case number, email and phone are also found with fixed rules. Names from your own name list are always masked, even if the model misses them. The masked text goes on to the next bee."],
  "pgg-eigen": ["Search custom labels", "Masks what you name in plain language: person, case number, date of birth. Dutch citizen service numbers (with the eleven test), IBANs, Dutch licence plates, postcodes, email addresses and phone numbers are found by fixed rules, without a model. GLiNER (gliner_multi_pii-v1, Apache 2.0, ±350 MB on first use) finds the rest: it points at places in the text and so cannot make anything up. After Mask personal data it adds what Redact missed, with the same kind of codes, so Restore names puts everything back."],
  samenvatten: ["Summarise", "Short summary, in English. The summary goes on as text; the original stays with this bee. Long texts are done in parts."],
  toxic: ["Hate speech?", "Flags hateful, abusive or threatening language, in 35 languages. Adds a label; the text itself passes through unchanged. Meant as a first sieve, not a verdict."],
  actiepunten: ["Action items", "Pulls out the sentences in which something has to happen, is asked, agreed or decided, with the speaker if known. Fixed rules, no language model: the small language model proved unreliable here."],
  b1: ["Rewrite to B1", "The same content in plain English (CEFR level B1): short sentences, everyday words, active voice."],
  checklist: ["Checklist", "Runs the document past a checklist: clear purpose, explicit decision, structure, jargon, reading level. Stars and one improvement per point. The text itself passes through unchanged."],
  "nl-en": ["To English", "Dutch → English, sentence by sentence, on the device. If the language is already known to be English, the text passes through unchanged."],
  "en-nl": ["To Dutch", "English → Dutch, sentence by sentence, on the device. If the language is already known to be Dutch, the text passes through unchanged."],
  voorlezen: ["Read aloud", "Reads the text aloud. Nathalie (Flemish, Piper) is preferred. She and the three Supertonic 3 voices (Emma, Lucas, Noah) run in the browser and deliver a wav file of the first 3000 characters; Supertonic downloads about 400 MB the first time. Supertonic is under the OpenRAIL-M licence: do not use it to deceive or to imitate someone without consent, and if you publish the speech, state that a computer made it. The device's own voice often sounds more natural, but only plays."],
  vragenlijst: ["Want / may / can", "An AI idea through the questionnaire: what do we want, is it allowed, can we do it. Coming."],
  zoeken: ["Search with sources", "Ask your document a question. Searches by meaning, not literal words, and returns the best-matching passages with their place in the document. Those passages go on as text."],
  antwoord: ["Give an answer", "Answers your question using only the incoming text, and names the passage where it says so. Put this bee after Search."],
  claude: ["Report by Claude", "Sends the text to Claude (Anthropic) and gets a report back following your template, with the context you provide. This bee sends text off the device: put Mask personal data before it. You see first what will be sent."],
  "claude-app": ["Report via the Claude app", "Prepares the instruction and the text for you to copy to the Claude app or claude.ai, and waits until you paste the answer back here. No API key needed. Put Mask personal data before it and Restore names after it. Nothing leaves until you copy it yourself."],
  terugzetten: ["Restore names", "Replaces the codes ([VOORNAAM-7F3A]) with the real names and numbers again, and reports codes it does not know. The list never left the device. Put this bee after Report by Claude or Report via the Claude app."],
};

export const LEV_EN = {
  "Anthropic API · eigen sleutel": "Anthropic API · your own key",
  "zelf kopiëren en plakken · geen sleutel": "copy and paste yourself · no key",
  "EmbeddingGemma 2 (open) · idee Michiel Buisman": "EmbeddingGemma 2 (open) · idea Michiel Buisman",
  "Piper of Supertonic 3 (open), of de stem van het toestel": "Piper or Supertonic 3 (open), or the device's voice",
  "Qwen3 · idee Michiel Buisman": "Qwen3 · idea Michiel Buisman",
  "eigen regels (geen model)": "own rules (no model)",
  "idee Michiel Buisman (AIUE)": "idea Michiel Buisman (AIUE)",
  "lokaal, geen model": "local, no model",
};

export const GROEPEN_EN = { lezen: "Read", luisteren: "Listen", kijken: "Look", begrijpen: "Understand", schrijven: "Write", vertalen: "Translate", spreken: "Speak", samen: "Together", buiten: "Off the device", test: "Test bees" };

export const SLEUTELS_EN = {
  krant: "columns", tekst: "text", audio: "audio", beeld: "image", woorden: "timed words", sprekers: "speakers", stopwoorden: "filler words", toon: "tone",
  taal: "language", onderwerpen: "topics", pgg: "personal data", tags: "keywords", spraak: "speech (wav)",
};

export const RECEPTEN_EN = {
  "scan-voorlezen": "Read a scan aloud",
  krant: "Newspaper clipping",
  modellen: "Compare small models",
  notulen: "Meeting → minutes", brief: "Scanned letter", woo: "Redact an FOI document", inspraak: "Public consultation responses",
  inspectie: "Inspection photo", hoorzitting: "Hearing", idee: "Test an AI idea", memo: "Memo ready?", burgerbrief: "Letter to residents in B1",
  anderstalig: "Letter in another language", verslag: "Meeting → report with Claude", "verslag-app": "Meeting → report via the Claude app", teamgeheugen: "Ask a document", voorlezen: "Read a decision aloud",
  "zonder-eh": "Recording without ums",
};

export const KNIPSTANDEN_EN = { precision: "careful · only what is certain (from 75 %)", balanced: "normal · what the counter sees too (from 65 %)", recall: "generous · rather too much than too little" };
export const STEMMEN_EN = { "nl_BE-nathalie-medium": "Nathalie (Flemish) · preferred · makes a wav file",
  ...Object.fromEntries([["F5", "Emma"], ["M1", "Lucas"], ["M5", "Noah"]].map(([x, naam]) => [`st-${x}`, `${naam} (${x[0] === "F" ? "female" : "male"}) · Supertonic 3 · wav, ±400 MB`])),
  toestel: "This device's voice · playback only" };
export const BEWARING_EN = { "inhoud wordt standaard niet bewaard": "content is not retained by default", "inhoud wordt 30 dagen bewaard": "content is retained for 30 days" };
