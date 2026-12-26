// Welke instellingen elke werkbij zelf heeft (wens Rick, 24 december 2026: "per werkbij een optie waarmee je extra
// settings en context kan meegeven"). Uitgangspunt: alleen wat het model achter de bij echt aankan, nagekeken in de
// API's van Desert Ant SDK 7.1.1 en de andere pakketten. Vrije context kan alleen bij de bijen met een taalmodel; een
// model als Voz of Redact heeft daar geen ingang voor. Waar we zelf iets toevoegen (vaste verbeteringen, extra
// signaalwoorden) staat dat in de uitleg.
import { tl } from "../i18n.js";

const keuze = (k, naam, waarden, standaard = "", uitleg = "") => ({ k, soort: "keuze", naam, waarden, standaard, uitleg });
const getal = (k, naam, standaard, min, max, stap = 1, eenheid = "", uitleg = "") => ({ k, soort: "getal", naam, standaard, min, max, stap, eenheid, uitleg });
const tekst = (k, naam, max, uitleg = "", { regels = 1, voorbeeld = "" } = {}) => ({ k, soort: "tekst", naam, max, uitleg, regels, voorbeeld });
const vink = (k, naam, standaard, uitleg = "") => ({ k, soort: "vink", naam, standaard, uitleg });
const algemeen = () => ["", tl("volg de algemene instelling", "follow the general setting")];

// Labels van Redact in gewone taal; ORG staat in de SDK standaard uit.
const REDACT = [["GIVEN_NAME", "voornaam", "first name"], ["SURNAME", "achternaam", "surname"], ["STREET_NAME", "straat", "street"], ["BUILDING_NUMBER", "huisnummer", "house number"], ["SECONDARY_ADDRESS", "toevoeging adres", "address line 2"],
  ["CITY", "plaats", "city"], ["STATE", "provincie of staat", "state"], ["ZIP_CODE", "postcode", "postcode"], ["EMAIL", "e-mail", "email"], ["PHONE", "telefoon", "phone"], ["CREDIT_CARD", "creditcard", "credit card"], ["BANK_ACCOUNT", "bankrekening", "bank account"],
  ["ROUTING_NUMBER", "bankcode", "routing number"], ["IP_ADDRESS", "IP-adres", "IP address"], ["URL", "webadres", "web address"], ["GOVERNMENT_ID", "identiteitsnummer", "government ID"], ["PASSPORT", "paspoort", "passport"], ["DRIVERS_LICENSE", "rijbewijs", "driving licence"],
  ["TAX_ID", "belastingnummer", "tax ID"], ["SSN", "BSN of sofinummer", "social security number"], ["IMEI", "IMEI", "IMEI"], ["ORG", "organisatie", "organisation"]].map(([id, nl, en]) => [id, tl(nl, en)]);

const context = () => tekst("context", "Context", 1500, tl("Achtergrond die het model mag gebruiken om de tekst te begrijpen: project, rollen, afkortingen.", "Background the model may use to understand the text: project, roles, abbreviations."),
  { regels: 4, voorbeeld: tl("Bijvoorbeeld: project Kerkstraat, fase 2. DO = definitief ontwerp. De lezer is een wethouder.", "For example: project Church Street, phase 2. FD = final design. The reader is an alderman.") });
const aanwijzing = () => tekst("aanwijzing", tl("Extra aanwijzing", "Extra instruction"), 600, tl("Komt bij de vaste opdracht van deze bij.", "Is added to this bee's fixed instruction."),
  { regels: 2, voorbeeld: tl("Bijvoorbeeld: noem bedragen en datums altijd.", "For example: always mention amounts and dates.") });
const temperatuur = () => getal("temperatuur", tl("Vrijheid (temperatuur)", "Freedom (temperature)"), 0.2, 0, 1, 0.1, "", tl("Laag blijft dicht bij de tekst; hoog varieert meer en verzint sneller.", "Low stays close to the text; high varies more and makes things up sooner."));
const verbeteringen = (naam, uitleg) => tekst("vervang", naam, 1500, uitleg, { regels: 3, voorbeeld: tl("fout = goed, één per regel", "wrong = right, one per line") });

/** `d` geeft de lijsten door die al in modules.js staan (stemmen, knipstanden, modellen), zodat ze op één plek blijven. */
export function bijOpties(d) {
  const schrijver = () => [context(), aanwijzing(), keuze("model", tl("Taalmodel", "Language model"), [algemeen(), ["klein", "Qwen3 0.6B"], ["normaal", "Qwen3 1.7B"], ...d.testmodellen], "", tl("Elk model laadt bij het eerste gebruik (0,7 tot 3,4 GB grafisch geheugen).", "Each model loads on first use (0.7 to 3.4 GB of graphics memory).")), temperatuur()];
  const tester = [context(), aanwijzing(), keuze("opdracht", tl("Opdracht", "Instruction"), [algemeen(), ...d.testopdrachten]), tekst("eigen", tl("Eigen opdracht", "Own instruction"), 600, tl("Telt alleen als je bij Opdracht 'Eigen opdracht' kiest.", "Only counts if you choose 'Own instruction' above."), { regels: 2 }), temperatuur()];
  const minduur = getal("minduur", tl("Kortste stopwoordje", "Shortest filler word"), 0.12, 0.05, 1, 0.01, "s", tl("Wat korter duurt, telt niet mee.", "Anything shorter is ignored."));
  const vraag = tekst("vraag", tl("Eigen vraag", "Own question"), 300, tl("Leeg: de vraag die bij de invoer staat. Zo kunnen meer bijen elk hun eigen vraag stellen.", "Empty: the question at the input. This way several bees can each ask their own question."));
  const vertaler = [verbeteringen(tl("Vaste vertalingen", "Fixed translations"), tl("Wordt na het vertalen toegepast op de uitkomst: het woord dat het model kiest = het woord dat jij wilt. Het vertaalmodel zelf neemt geen context aan.", "Applied to the result after translating: the word the model picks = the word you want. The translation model itself takes no context."))];
  const claude = [context(), aanwijzing(), tekst("sjabloon", tl("Eigen sjabloon", "Own template"), 3000, tl("Leeg: het sjabloon bij de invoer.", "Empty: the template at the input."), { regels: 6 })];
  const uit = {
    ocr: [keuze("indeling", tl("Indeling", "Layout"), [["", tl("zelf bepalen", "detect")], ["6", tl("één blok tekst", "one block of text")], ["4", tl("één kolom, wisselende letters", "one column, varying sizes")], ["11", tl("losse stukjes tekst", "scattered text")]], "", tl("Hoe Tesseract de pagina opdeelt. Telt niet na de bij Krantenkolommen.", "How Tesseract divides the page. Does not count after the Newspaper columns bee.")),
      vink("uitsnijden", tl("Alleen de hoofdkolom", "Main column only"), true, tl("Laat flarden van een buurkolom weg.", "Leaves out fragments of a neighbouring column."))],
    voz: [verbeteringen(tl("Vaste verbeteringen", "Fixed corrections"), tl("Voz neemt zelf geen context of woordenlijst aan. Deze verbeteringen gaan daarom na het transcriberen over de tekst en de woorden.", "Voz itself takes no context or word list. These corrections are therefore applied to the text and the words afterwards.")),
      keuze("gpu", tl("Rekenen op", "Run on"), [["", tl("zelf kiezen (snelste)", "choose (fastest)")], ["cpu", tl("alleen de processor", "processor only")], ["gpu", tl("altijd de grafische kaart", "always the graphics card")]]),
      keuze("geheugen", tl("Geheugen", "Memory"), [algemeen(), ["laag", tl("zuinig (trager)", "low (slower)")], ["ruim", tl("ruim (sneller)", "high (faster)")]])],
    cohere: [keuze("taal", tl("Gesproken taal", "Spoken language"), [["", tl("zelf bepalen", "detect")], ["nl", tl("Nederlands", "Dutch")], ["en", tl("Engels", "English")], ["de", tl("Duits", "German")], ["fr", tl("Frans", "French")], ["es", tl("Spaans", "Spanish")], ["it", tl("Italiaans", "Italian")], ["pt", tl("Portugees", "Portuguese")], ["pl", tl("Pools", "Polish")], ["el", tl("Grieks", "Greek")], ["ar", tl("Arabisch", "Arabic")], ["zh", tl("Chinees (Mandarijn)", "Chinese (Mandarin)")], ["ja", tl("Japans", "Japanese")], ["ko", tl("Koreaans", "Korean")], ["vi", tl("Vietnamees", "Vietnamese")]], "", tl("Kies de taal bij een opname van een paar seconden: dan raadt het model vaker mis.", "Choose the language for a recording of a few seconds: the model guesses wrong more often then.")),
      keuze("modus", tl("Weergave", "Transcript"), [["clean", tl("opgeschoond (zonder eh's)", "clean (without ums)")], ["verbatim", tl("letterlijk", "verbatim")]], "clean"),
      verbeteringen(tl("Vaste verbeteringen", "Fixed corrections"), tl("Dit model neemt zelf geen context of woordenlijst aan. Deze verbeteringen gaan daarom na het transcriberen over de tekst en de woorden.", "This model itself takes no context or word list. These corrections are therefore applied to the text and the words afterwards."))],
    who: [getal("aandeel", tl("Kleinste aandeel van een spreker", "Smallest share of a speaker"), 8, 0, 40, 1, "%", tl("Wie minder spreekt, telt niet als aparte spreker. Lager als er iemand maar kort aan het woord is.", "Anyone who speaks less is not counted as a separate speaker. Lower it if someone speaks only briefly."))],
    ear: [getal("vensters", tl("Aantal luisterstukken", "Number of listening windows"), 3, 1, 10, 1, tl("van 30 s", "of 30 s"), tl("Meer is zekerder bij opnames met muziek of meer talen, maar duurt langer.", "More is surer for recordings with music or several languages, but takes longer.")),
      vink("zeker", tl("Alleen als het zeker is", "Only when sure"), false, tl("Twijfelt het model, dan wordt de taal 'onbekend'.", "If the model is in doubt, the language becomes 'unknown'."))],
    uhm: [keuze("stand", tl("Gevoeligheid", "Sensitivity"), d.knipstanden, "balanced"), minduur],
    knip: [keuze("stand", tl("Hoe streng knippen", "How strictly to cut"), [algemeen(), ...d.knipstanden]), minduur],
    clear: [getal("sterkte", tl("Sterkte", "Strength"), 100, 0, 100, 5, "%", tl("Lager laat meer van het oorspronkelijke geluid staan.", "Lower keeps more of the original sound.")),
      keuze("niveau", tl("Volume", "Loudness"), [["-14", "−14 LUFS (Spotify, YouTube)"], ["-16", "−16 LUFS"], ["-19", "−19 LUFS (Apple Podcasts)"], ["-23", tl("−23 LUFS (omroep)", "−23 LUFS (broadcast)")], ["geen", tl("niet aanpassen", "leave as is")]], "-16"),
      getal("versterking", tl("Hoogstens harder", "Boost at most"), 40, 0, 60, 1, "dB", tl("Lager als stille stukken te veel ruis geven.", "Lower it if quiet parts give too much noise."))],
    gezichten: [getal("zekerheid", tl("Zekerheid", "Certainty"), 30, 5, 95, 5, "%", tl("Lager vindt meer gezichten, maar blokt ook sneller iets wat geen gezicht is.", "Lower finds more faces, but also blurs things that are not faces sooner.")),
      getal("klein", tl("Kleinste gezicht", "Smallest face"), 32, 8, 200, 1, "px", tl("Lager voor mensen op de achtergrond.", "Lower it for people in the background.")),
      getal("hoogstens", tl("Hoogstens", "At most"), 20, 1, 200, 1, tl("gezichten", "faces"), tl("Let op: staan er meer mensen op de foto, dan blijft de rest herkenbaar. Zet hem hoger bij een groepsfoto.", "Note: if there are more people in the photo, the rest stay recognisable. Raise it for a group photo."))],
    eye: [getal("aantal", tl("Trefwoorden", "Keywords"), 10, 1, 40, 1, "", tl("Hoeveel er in de beschrijving komen.", "How many go into the description.")), keuze("streng", tl("Wanneer telt een trefwoord", "When does a keyword count"), [["recommended", tl("gewoon", "normal")], ["strict", tl("streng: alleen wat zeker is", "strict: only what is certain")]], "recommended")],
    moderator: [getal("drempel", tl("Drempel", "Threshold"), 50, 5, 95, 5, "%", tl("Vanaf welke score het 'liever niet' wordt.", "From which score it becomes 'better not'.")),
      keuze("beleid", tl("Beleid", "Policy"), [["standard", tl("standaard", "standard")], ["allowTopless", tl("ontbloot bovenlijf mag", "topless allowed")]], "standard"),
      keuze("kwaliteit", tl("Nauwkeurigheid", "Accuracy"), [["", tl("standaard van het model", "model default")], ["fast", tl("snel", "fast")], ["balanced", tl("gemiddeld", "balanced")], ["accurate", tl("nauwkeurig (trager)", "accurate (slower)")]])],
    tongue: [vink("zeker", tl("Alleen als het zeker is", "Only when sure"), false, tl("Liggen twee talen te dicht bij elkaar, dan wordt de taal 'onbekend'.", "If two languages are too close, the language becomes 'unknown'."))],
    gist: [getal("aantal", tl("Hoogstens", "At most"), 5, 1, 36, 1, tl("onderwerpen", "topics")), getal("drempel", tl("Drempel", "Threshold"), undefined, 1, 95, 1, "%", tl("Leeg: de drempel van het model. Lager geeft meer onderwerpen.", "Empty: the model's own threshold. Lower gives more topics."))],
    redact: [getal("zekerheid", tl("Zekerheid", "Certainty"), undefined, 5, 99, 1, "%", tl("Leeg: de standaard van het model. Lager maskeert meer, ook onterecht.", "Empty: the model's default. Lower masks more, also wrongly.")),
      { k: "labels", soort: "meer", naam: tl("Wat maskeren", "What to mask"), waarden: REDACT, standaard: REDACT.map(([id]) => id).filter((x) => x !== "ORG"), uitleg: tl("Organisaties staan standaard uit.", "Organisations are off by default.") },
      vink("regels", tl("Ook met vaste regels zoeken", "Also search with fixed rules"), true, tl("BSN (elfproef), IBAN, kenteken, postcode, datum, zaaknummer, e-mail en telefoon.", "Dutch BSN (checksum), IBAN, licence plate, postcode, date, case number, email and phone."))],
    "pgg-eigen": [tekst("labels", tl("Labels om te zoeken", "Labels to search for"), 600, tl("Leeg: de labels bij de invoer. Komma ertussen; Engels in het enkelvoud werkt het best.", "Empty: the labels at the input. Commas in between; English in the singular works best."), { regels: 2 }),
      keuze("drempel", tl("Drempel", "Threshold"), [algemeen(), ...["0.2", "0.3", "0.4", "0.5", "0.6"].map((x) => [x, `${x * 100} %`])]), keuze("variant", "Model", [algemeen(), ["int8", tl("klein (±350 MB)", "small (±350 MB)")], ["fp32", tl("volledig (±1,2 GB)", "full (±1.2 GB)")]])],
    toxic: ["haat:HATEFUL:Haatdragend:Hateful", "belediging:ABUSIVE:Beledigend:Abusive", "dreiging:THREAT:Bedreigend:Threatening"].map((x) => { const [k, , nl, en] = x.split(":"); return getal(k, tl(`Drempel ${nl.toLowerCase()}`, `Threshold ${en.toLowerCase()}`), undefined, 1, 99, 1, "%", tl("Leeg: de drempel van het model.", "Empty: the model's own threshold.")); }),
    actiepunten: [tekst("woorden", tl("Extra signaalwoorden", "Extra signal words"), 400, tl("Zinnen met een van deze woorden tellen ook als actiepunt. Komma ertussen.", "Sentences with one of these words also count as action items. Commas in between."), { voorbeeld: tl("Bijvoorbeeld: toezegging, vóór de zomer, oppakken", "For example: commitment, before summer, follow up") })],
    samenvatten: [keuze("lengte", tl("Lengte", "Length"), [["3", tl("kort (3 zinnen)", "short (3 sentences)")], ["8", tl("gewoon (8 zinnen)", "normal (8 sentences)")], ["15", tl("uitgebreid (15 zinnen)", "detailed (15 sentences)")]], "8"), keuze("vorm", tl("Vorm", "Form"), [["tekst", tl("lopende tekst", "running text")], ["punten", tl("opsomming", "bulleted list")]], "tekst"), ...schrijver()],
    b1: [keuze("niveau", tl("Taalniveau", "Language level"), [["A2", tl("A2 (nog eenvoudiger)", "A2 (simpler still)")], ["B1", "B1"], ["B2", tl("B2 (iets moeilijker)", "B2 (a little harder)")]], "B1"), keuze("vorm", tl("Aanspreken met", "Address as"), [["u", tl("u", "you (formal)")], ["je", tl("je", "you (informal)")]], "u"), ...schrijver()],
    checklist: [tekst("punten", tl("Eigen checklist", "Own checklist"), 1000, tl("Leeg: doel, besluit, structuur, jargon en leesniveau. Anders jouw punten, één per regel.", "Empty: purpose, decision, structure, jargon and reading level. Otherwise your points, one per line."), { regels: 4 }), ...schrijver()],
    title: [keuze("vorm", tl("Doorgeven", "Pass on"), [["boven", tl("titel boven de tekst", "title above the text")], ["los", tl("alleen titel en omschrijving", "only title and description")]], "boven")],
    clips: [getal("aantal", tl("Hoogstens", "At most"), undefined, 1, 20, 1, tl("fragmenten", "clips"), tl("Leeg: het model bepaalt het aantal zelf, naar de lengte van de tekst.", "Empty: the model decides from the length of the text."))],
    "nl-en": vertaler, "en-nl": vertaler,
    voorlezen: [keuze("stem", tl("Stem", "Voice"), [algemeen(), ...d.stemmen]), getal("tempo", "Tempo", 100, 60, 160, 5, "%", tl("Werkt bij de stemmen van Supertonic en van het toestel, niet bij Nathalie.", "Works with the Supertonic and device voices, not with Nathalie."))],
    zoeken: [vraag, getal("aantal", tl("Passages", "Passages"), 4, 1, 12)],
    antwoord: [vraag, ...schrijver()],
    "claude-app": claude,
    claude: [...claude, keuze("model", "Model", [algemeen(), ...d.claudemodellen])],
  };
  for (const id of d.testbijen) uit[id] = tester;
  return uit;
}
