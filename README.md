# antbench-web

Kleine AI-modellen die **in de browser** draaien, op je eigen telefoon of laptop.
Wat je invoert (een opname, een foto, een tekst) wordt op het toestel zelf verwerkt;
de server levert alleen de bestanden van de app. Bedoeld om te laten zien wat een
ambtenaar met kleine, lokale modellen kan, zonder dat een document de deur uitgaat.

Proberen: **https://hummingbees.eu/** (een proef, zonder garantie; zie de [privacyverklaring](https://hummingbees.eu/privacy/)).

![AntBench: losse modellen per tabblad](docs/img/antbench.png)

De modellen komen van [Desert Ant Labs](https://desertant.com) (spraak, sprekers,
beeld, taal, onderwerpen, persoonsgegevens) en uit open bronnen (OCR, vertalen,
zoeken, schrijven, voorlezen). Zie [Bronnen en dank](#bronnen-en-dank).

## De ingangen

| Ingang | Waar | Voor wie |
|---|---|---|
| **Startpagina** | [`/`](https://hummingbees.eu/) | Uitleg, de twee ingangen hieronder, en korven om meteen te gebruiken: vijf voorbeelden plus je eigen korven uit de studio |
| **AntBench** | [`/antbench/`](https://hummingbees.eu/antbench/) | Eén model van Desert Ant Labs tegelijk proberen: wat doet Voz met mijn opname, wat ziet Eye in mijn foto |
| **Nieuws** | [`/nieuws/`](https://hummingbees.eu/nieuws/) | Nieuws en onderzoek over kleine modellen, dagelijks bijgewerkt door een AI-assistent; elke samenvatting verwijst naar de bron |
| **Studio** | [`/ketting/`](https://hummingbees.eu/ketting/) | Ontwikkelhulpmiddel: modellen in een korf zetten tot een vaste taak, en die bewaren |

Een korf die je in de studio bewaart (*Bewaar korf*, een `.korf.json`) zet je op de startpagina met
*Eigen korf toevoegen*. Hij staat dan alleen in die browser (localStorage) en opent in het eenvoudige
gebruikersscherm: invoer, Start, resultaat. Wie de korf gebruikt, heeft de studio niet nodig.

## De ketting

Een **kraal** is één model of één bewerking. Je sleept kralen uit de voorraad in de
volgorde die je wilt, geeft de ketting een opname, foto of tekst, en elke kraal
geeft zijn resultaat door aan de volgende.

![De ketting: voorraad links, geregen kralen en invoer rechts](docs/img/ketting.png)

### Hoe het doorgeven werkt

Door de ketting reist één **pakket**. Daarin zit wat er op dat moment is: audio,
beeld, tekst, en labels zoals de taal of het onderwerp.

- **De tekst is de rode draad.** Sommige kralen maken er een nieuwe tekst van
  (transcriberen, scan lezen, maskeren, samenvatten, vertalen). De volgende kraal
  werkt dan met die nieuwe tekst.
- **Andere kralen plakken alleen een label op het pakket** (taal, onderwerp,
  sprekers). De tekst zelf gaat ongewijzigd door.
- **Labels worden gebruikt.** *Naar Engels* slaat over als het taallabel al
  Engels zegt; *Transcriberen* deelt de tekst per spreker in als *Sprekers* al
  gedraaid heeft.
- **Een schakel is groen of rood.** Groen: de kraal krijgt wat hij nodig heeft.
  Rood: er ontbreekt iets, bijvoorbeeld *Transcriberen* zonder audio.

De uitkomst is een **logboek**: per kraal een kaart die verschijnt zodra hij klaar
is, met wat hij kreeg, wat hij opleverde en wat er doorgaat. Zo zie je ook de
tussenresultaten.

![Logboek: twee label-kralen, daarna maskeren en vertalen](docs/img/logboek.png)

In dit voorbeeld zie je ook waar het misgaat: het onderwerp klopt niet (de lijst
van 36 onderwerpen is Engels en algemeen) en de vertaling maakt van "heer"
"Lord". Het logboek is er juist om dat te kunnen zien.

Een ketting deel je met de knop *Deel deze ketting*: de volgorde staat in het
adres (`#k=ocr,redact,samenvatten`). Tekstresultaten sla je op als Word, PDF of
Markdown, per kraal of als heel verslag; *Alles als ZIP* geeft ook de audio.

### Gebruikersscherm: een ketting voor op de telefoon

De studio is om kettingen te bouwen. Wie een ketting alleen wil gebruiken, heeft de voorraad en het slepen niet nodig. *Deel voor gebruikers* geeft een link naar dezelfde ketting als eenvoudige pagina: de invoer die de ketting nodig heeft (opnemen, foto of tekst), één knop *Start*, de stappen als lijstje en daaronder het resultaat met *Opslaan*. Alles staat onder elkaar en past op een telefoon. Wat elke stap deed staat ingeklapt onder het resultaat.

De link is de studiolink met `&u=1` erachter, bijvoorbeeld `…/ketting/#k=voz,who,redact,claude,terugzetten&u=1`. Onderaan staat een link terug naar de studio.

![Gebruikersscherm op een telefoon](docs/img/gebruik.png)

### Archief: sessies terughalen

Elke run wordt bewaard in het archief op het toestel (IndexedDB in de browser): de invoer, de ketting, wat elke stap opleverde en het resultaat. Onder *Archief* staat de lijst; *Open* zet een sessie terug zoals hij was, zodat je het resultaat opnieuw kunt opslaan als Word of PDF.

- **Opnieuw vanaf een stap.** Open een stap en kies *Opnieuw vanaf deze stap*, of gebruik *Verslag opnieuw maken*: de eerdere stappen blijven staan. Zo maak je een verslag met een ander sjabloon zonder opnieuw te transcriberen.
- **ZIP.** Per sessie een bestand met alles erin, als back-up of om naar een ander toestel te verhuizen (*Sessie uit ZIP…*).
- **Bewaartermijn.** Standaard 30 dagen; daarna wordt een sessie bij het openen van de pagina verwijderd. Instelbaar op 7, 30 of 90 dagen of altijd. *Alles wissen* leegt het archief.
- **Opname.** De opname gaat standaard mee, zodat je opnieuw kunt transcriberen. Uitvinken scheelt ruimte.

Wat je moet weten: het archief bevat de ongemaskeerde invoer en de echte namen, onversleuteld. De API-sleutel zit er niet in. Browseropslag is geen back-up: de browser mag hem wissen bij ruimtegebrek, Safari doet dat na zeven dagen niet gebruiken (tenzij de app op het beginscherm staat), en het archief hoort bij het webadres. Bewaar wat belangrijk is als ZIP.

## De kralen

*Krijgt → geeft* zegt wat een kraal uit het pakket nodig heeft en wat hij
toevoegt. Staat er bij *geeft* "tekst", dan vervangt de kraal de tekst die
doorgaat; anders gaat de tekst ongewijzigd door.

### 📄 Lezen

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Scan lezen** | Tesseract (Nederlands) | beeld → tekst | Leest de tekst uit een foto of scan. Maakt de foto eerst leesbaar (schaduw weg, contrast), zoekt het tekstblok, leest alleen dat blok, en zet afgebroken woorden en regels weer aan elkaar tot alinea's. Meldt hoe zeker de herkenning is. |

### 🎙️ Luisteren

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Transcriberen** | Desert Ant Voz | audio → tekst | Spraak naar tekst, met per woord het tijdstip. Herkent de taal zelf. |
| **Sprekers** | Desert Ant Who | audio → sprekers, tekst | Wie sprak wanneer. Is er al een transcript, dan wordt het per spreker ingedeeld. |
| **Gesproken taal** | Desert Ant Ear | audio → taal (label) | Welke taal er gesproken wordt, uit de eerste halve minuut. |
| **Stopwoordjes wegknippen** | Desert Ant Uhm | audio → audio, spraak (wav) | Knipt de eh's en uhm's uit de opname. Vóór *Transcriberen* wordt het transcript gemaakt van de opgeschoonde opname; ná *Transcriberen* gaat de knip langs de woordgrenzen en verdwijnen ze ook uit de tekst. Je kiest hoe streng er geknipt wordt: *voorzichtig* (vanaf 75 % zekerheid), *gewoon* (vanaf 65 %, de standaard en gelijk aan de teller) of *ruim*. Het model is getraind op Engels; Nederlands is door de makers niet gemeten. Luister het resultaat na. |
| **Opschonen** | Desert Ant Clear | audio → audio | Ruis en galm weg, volume gelijkgetrokken. Bedoeld om terug te luisteren. Niet vóór *Transcriberen* zetten: het transcript wordt er slechter van. |
| **Stopwoordjes** | Desert Ant Uhm | audio → stopwoordjes (label) | Telt de eh's en uhm's in een opname en geeft aan waar ze zitten. |

### 📷 Kijken

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Gezichten vervagen** | Desert Ant Face (alleen de detector) | beeld → beeld | Zoekt gezichten en maakt ze onherkenbaar met grove blokken. De bewerkte foto gaat door naar de volgende kraal. Het model zoekt alleen waar een gezicht zit; het herkent niet wie het is. |
| **Foto beschrijven** | Desert Ant Eye | beeld → trefwoorden, tekst | Scène, trefwoorden, mensen, dieren, kwaliteit. Geeft een korte beschrijving door als tekst. |
| **Geschikt om te delen?** | Desert Ant Moderator | beeld → oordeel (label) | Schat in of een foto ongepast is. Een close-up met veel huid scoort al snel hoog. |

### 🔍 Begrijpen

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Taal van de tekst** | Desert Ant Tongue | tekst → taal (label) | Stelt de taal vast. |
| **Onderwerpen** | Desert Ant Gist | tekst → onderwerp (label) | Waar de tekst over gaat, gekozen uit 36 vaste onderwerpen. |
| **Persoonsgegevens maskeren** | Desert Ant Redact | tekst → tekst, lijst | Namen, adressen en nummers worden codes zoals `[VOORNAAM-7F3A]`, net als in de iPhone-app: het begin van een HMAC-SHA256 met een willekeurige sleutel per stuk. Dezelfde naam krijgt binnen een stuk overal dezelfde code, in een ander stuk een andere. De vaste regels van *Eigen labels zoeken* (BSN, IBAN, kenteken, …) draaien standaard mee en zijn bij ⚙ uit te zetten. De gemaskeerde tekst gaat door, zodat latere kralen de gegevens niet meer zien. Het model mist weleens een naam: kijk de tekst na voordat je hem verstuurt. Namen uit je eigen *namenlijst* (bij *Verslag door Claude*) worden altijd gemaskeerd, ook als het model ze mist. |
| **Haatdragende taal?** | Desert Ant Toxic | tekst → toon (label) | Signaleert haatdragende, beledigende of bedreigende taal, in 35 talen. Een eerste zeef, geen oordeel. |
| **Actiepunten** | vaste regels, geen model | tekst → tekst | Haalt de zinnen eruit waarin iets moet gebeuren, gevraagd, afgesproken of besloten wordt, met de spreker erbij. |
| **Eigen labels zoeken** | regels + GLiNER | tekst → tekst, lijst | Maskeert wat je zelf opgeeft (standaard: person, organization, street address, date of birth, case number; Engelse labels in het enkelvoud werken het best, de tekst mag Nederlands zijn). Drempel (20 tot 60 %) en model (klein ±350 MB of volledig ±1,2 GB) zijn in te stellen; de uitkomst laat zien waar GLiNER het zekerst over was, ook onder de drempel. BSN (met elfproef), IBAN (met controlegetal), kenteken, postcode, datum in cijfers, nummer na zaaknummer/dossiernummer/kenmerk, e-mail en telefoonnummer vindt hij met vaste regels, zonder model. De rest zoekt *GLiNER* (`gliner_multi_pii-v1`, Apache 2.0, ±350 MB bij het eerste gebruik). GLiNER wijst plekken in de tekst aan en schrijft niets, dus het kan niets verzinnen. Na *Persoonsgegevens maskeren* vult hij aan wat Redact miste, met dezelfde soort codes; *Namen terugzetten* zet alles terug. |

### ✍️ Schrijven (taalmodel, vraagt WebGPU)

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Samenvatten** | Qwen3 | tekst → tekst | Korte samenvatting in het Nederlands. Lange teksten gaan in delen. |
| **Herschrijven naar B1** | Qwen3 | tekst → tekst | Dezelfde inhoud in eenvoudig Nederlands: korte zinnen, gewone woorden. |
| **Checklist** | Qwen3 | tekst → beoordeling | Het stuk langs vijf punten: doel, besluit, structuur, jargon, leesniveau. De tekst zelf gaat ongewijzigd door. Naar een idee van Michiel Buisman. |

### 🌐 Vertalen

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Naar Engels** | Opus-MT | tekst → tekst | Nederlands naar Engels, zin voor zin. |
| **Naar Nederlands** | Opus-MT | tekst → tekst | Engels naar Nederlands, zin voor zin. |

### 🔊 Spreken

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Voorlezen** | Piper of Supertonic 3, of de stem van het toestel | tekst → spraak (wav) | Leest de tekst voor. Standaard *Nathalie* (Piper, Vlaams): draait in de browser en levert een wav van de eerste 3000 tekens. Nathalie is de voorkeur. Of een van de drie stemmen van *Supertonic 3*: Emma, Lucas of Noah (Nederlands, ±400 MB bij het eerste gebruik). Alternatief de *stem van dit toestel*: klinkt vaak natuurlijker, maar speelt alleen af en levert geen bestand. De vorige Nederlandse stem (getraind op luisterboeken) klonk vlak en is vervangen. |

### ☁️ Buiten het toestel

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Verslag via de Claude-app** | de Claude-app of claude.ai, zonder API-sleutel | tekst → tekst | Zet de opdracht en de gemaskeerde tekst klaar om te kopiëren en wacht tot je het antwoord terugplakt. Waarschuwt bij codes die niet bij deze tekst horen. Later verder: open de sessie in het archief en tik *Verslag opnieuw maken*; de codes blijven gelijk. |
| **Verslag door Claude** | Claude Opus 5.5 of Fable 5.2, via de API van Anthropic met je eigen sleutel | tekst → tekst | De enige kraal die zelf tekst het toestel uit stuurt. Claude maakt een verslag volgens jouw sjabloon, met de projectcontext en de woordenlijst die je meegeeft. Het transcript krijgt tijden (`[0:12]`) en het verslag sluit af met *Te controleren*: de plekken waar de spraakherkenning onzeker is, met het tijdstip om terug te luisteren. Je ziet eerst precies wat er verstuurd wordt en moet dat goedkeuren. |

Bij deze kraal hoort **Namen terugzetten** (groep Begrijpen, lokaal): die vult de plaatshouders in het verslag weer in met de echte namen. De lijst met namen is het toestel nooit uit geweest.

Twee velden helpen tegen fouten van de spraakherkenning:

- **Woordenlijst**: vaktermen en afkortingen van het overleg (`serverruimte, stuurgroep, PvA = plan van aanpak`). Gaat mee naar Claude, dus zet er geen namen van personen in.
- **Namenlijst**: de deelnemers, één per regel, met varianten achter `|` en eventueel een rol achter `=`, bijvoorbeeld `De Vries | De Ves = voorzitter`. Blijft op het toestel. *Persoonsgegevens maskeren* vervangt deze namen altijd door een plaatshouder, ook de verhaspelde varianten; *Namen terugzetten* zet de eerste (juiste) schrijfwijze terug. Claude krijgt alleen de rol bij de plaatshouder.

### 🤝 Samen

| Kraal | Model | Krijgt → geeft | Wat hij doet |
|---|---|---|---|
| **Zoeken met bronvermelding** | EmbeddingGemma 2 (zonder WebGPU: multilingual-e5-small) | tekst + vraag → tekst | Je stelt een vraag aan je document. Zoekt op betekenis, niet op letterlijke woorden, en geeft de vier best passende passages met hun plek in het stuk. Naar een idee van Michiel Buisman. |
| **Antwoord geven** | Qwen3 (vraagt WebGPU) | tekst + vraag → tekst | Beantwoordt de vraag met alleen de tekst die binnenkomt en noemt de passage. Hoort na *Zoeken*. |
| *Willen / mogen / kunnen* | vragenlijst | tekst → tekst | *Komt.* Een AI-idee langs de vragen: wat willen we, mag het, kunnen we het. Naar een idee van Michiel Buisman (AI Usecase Explorer). |

## Voorbeelden

De teksten en de foto in deze voorbeelden zijn verzonnen.

### Scan lezen: een knipsel met een kolom ernaast

Links de foto zoals de kraal hem krijgt: grijs papier, schaduw, een stukje van de
kolom ernaast en afgebroken woorden. Rechts wat eruit komt.

![Scan lezen: foto van een knipsel en de gelezen tekst](docs/img/scan-lezen.png)

### Zoeken met bronvermelding

De vraag was "Mag ik stellingen op het trottoir zetten?". In het besluit staat
"steiger" en "stoep"; de kraal vindt de passage toch, omdat hij op betekenis
zoekt.

![Zoeken: de best passende passages met hun plek en score](docs/img/zoeken.png)

### Overleg → verslag met Claude

Het verhaal *Overleg → verslag met Claude* rijgt: Transcriberen → Sprekers → Persoonsgegevens maskeren → Verslag door Claude → Namen terugzetten. Alleen de gemaskeerde tekst gaat naar Anthropic, en pas nadat je hem hebt gezien:

![Controle vóór het versturen: de gemaskeerde tekst](docs/img/claude-controle.png)

Het verslag komt terug met plaatshouders; de laatste kraal vult ze lokaal weer in. Daarna sla je het op als Word, PDF of Markdown.

![Maskeren, verslag door Claude en namen terugzetten](docs/img/claude-verslag.png)

Wat je instelt, blijft in de browser op je toestel: je API-sleutel, de modelkeuze, de projectcontext en het sjabloon. Er zit een voorbeeldsjabloon in; een eigen sjabloon kun je plakken of uit een bestand laden (txt, md, docx).

### Actiepunten

Vaste regels in plaats van een taalmodel. De zin over het weer valt weg; de
toezeggingen blijven staan, met de spreker erbij.

![Actiepunten uit een overleg met twee sprekers](docs/img/actiepunten.png)

## Kant-en-klare verhalen

Bovenaan de ketting staan dertien verhalen. Eén klik en de kralen liggen klaar.

| Verhaal | Kralen | Begint met |
|---|---|---|
| Overleg → notulen | Transcriberen → Sprekers → Onderwerpen → Maskeren → Actiepunten | opname |
| Gescande brief | Scan lezen → Maskeren → Onderwerpen → Samenvatten → B1 | foto |
| Woo-stuk lakken | Maskeren → *Eigen labels* → Onderwerpen | tekst |
| Inspraakreacties | Maskeren → Onderwerpen → Samenvatten | tekst |
| Inspectiefoto | Gezichten vervagen → Foto beschrijven → Geschikt om te delen? → Samenvatten | foto |
| Hoorzitting | Transcriberen → Sprekers → Maskeren → Samenvatten | opname |
| AI-idee toetsen | *Willen/mogen/kunnen* → Checklist | tekst |
| Memo klaar? | Checklist → B1 | tekst |
| Burgerbrief in B1 | B1 → Naar Engels → Voorlezen | tekst |
| Anderstalige brief | Scan lezen → Taal → Naar Nederlands → Samenvatten | foto |
| Overleg → verslag via de Claude-app | Transcriberen → Sprekers → Maskeren → Verslag via de Claude-app → Namen terugzetten | opname |
| Overleg → verslag met Claude | Transcriberen → Sprekers → Maskeren → Verslag door Claude → Namen terugzetten | opname |
| Opname zonder eh's | Stopwoordjes wegknippen → Transcriberen | opname |
| Vraag aan een document | Zoeken → Antwoord geven | tekst + vraag |
| Besluit voorlezen | B1 → Voorlezen | tekst |

Schuingedrukte kralen bestaan nog niet; de ketting stopt daar.

## Lokaal: wat wel en niet over het netwerk gaat

- **Je invoer blijft op het toestel.** Opnames, foto's en teksten worden in de
  browser verwerkt.
- **Modellen worden één keer opgehaald**, bij het eerste gebruik van een kraal
  (van Hugging Face en een paar andere bestandsservers), en blijven daarna in
  de modelcache van de browser.
- **Eén uitzondering: de kraal *Verslag door Claude*.** Die stuurt de tekst die hij binnenkrijgt, de projectcontext en het sjabloon naar `api.anthropic.com`, met jouw eigen API-sleutel. Volgens de documentatie van Anthropic wordt API-invoer niet zonder toestemming gebruikt voor training; bij Opus 5.5 wordt de inhoud standaard niet bewaard, bij Fable 5.2 dertig dagen. De sleutel staat in de opslag van je browser: gebruik deze kraal niet op een gedeeld toestel, of wis de sleutel na afloop.
- **Zelf nagaan kan.** Elke run toont een netwerkteller, en de *vliegtuigtest*
  op de AntBench-pagina laat je met de vliegtuigmodus aan bewijzen dat een
  model zonder netwerk werkt.

## Wat nog niet goed gaat

**Opnemen in een zaal.** De browser bewerkt microfoongeluid standaard alsof je belt: ruisonderdrukking drukt verre stemmen weg en het volume regelt zich op wie het dichtst bij zit. Kies bij *Opnemen van* voor *zaal of vergadertafel* om dat uit te zetten; er komt dan ook meer zaalgeluid en galm mee. Niet elk toestel volgt de instelling op (de pagina meldt het als het toestel een bewerking aanhoudt), en de microfoon van een telefoon blijft klein: midden op tafel leggen of een losse tafelmicrofoon doet meer dan elke instelling. Transcribeer de ruwe opname; *Opschonen* is voor de luisterversie.

**iPhone en iPad.** Safari geeft een tabblad weinig geheugen en gooit de pagina zonder melding weg als het te veel wordt. Het transcriptiemodel gebruikt in de browser ongeveer 1,2 GB. Daarom staat op die toestellen *Zuinig met geheugen* aan: het transcriberen draait apart en geeft zijn geheugen terug voordat de volgende stap begint. Gemeten in Chrome op een laptop zakt het geheugen tijdens de stap *Sprekers* daarmee van ongeveer 1,8 GB naar onder 1 GB. Op een echte iPhone is dit nog niet bevestigd, en het taalmodel (de schrijfkralen) blijft daar een risico. De eerste test op een iPhone met iOS 26.5 liep ook met deze modus nog vast; daarom legt de pagina sinds 0.15.0 een *spoor* vast (stappen, tijden en toestelgegevens, geen inhoud) dat na het wegvallen te delen is. Dat spoor liet zien dat de pagina op de iPhone wegviel tijdens het transcriberen in het aparte proces. Sinds 0.16.0 draait het transcriptiemodel daar weer in de pagina zelf en worden de kleine modellen ervoor geladen in plaats van erna. Dat gaf *Out of memory*: het transcriptiemodel past op die iPhone niet samen met een ander model in één tabblad, in geen enkele volgorde. Sinds 0.16.1 draait het daar alleen, en herlaadt de pagina daarna om het geheugen vrij te maken; de tussenstand staat op het toestel en de ketting gaat vanzelf verder. Dat bleek niet genoeg: na *Sprekers* viel de pagina weg bij het laden van *Maskeren*, een model van 12 MB. Elk model brengt zijn eigen WebAssembly-kern van ruim 45 MB mee, en een tweede in dezelfde pagina is er op die iPhone één te veel. Sinds 0.16.2 geldt daar: één model per pagina. Je ziet de pagina dus bij elke stap met een model één keer verspringen. Ook dat hield niet altijd: de ene keer laadde het volgende model na het herladen wel, de andere keer viel de pagina meteen weg. Herladen geeft het geheugen daar kennelijk niet direct terug. Sinds 0.16.6 wacht de ketting na het herladen acht seconden en zegt de pagina op een iPhone vooraf dat dit nog niet betrouwbaar is. Alle browsers op de iPhone gebruiken dezelfde motor (WebKit), dus een andere browser helpt niet. Ook met wachten viel de pagina weg, zelfs terwijl hij stilstond: herladen geeft het geheugen daar niet terug, omdat de browser hetzelfde proces aanhoudt. Sinds 0.17.0 loopt elke stap met een model daarom in een nieuw tabblad, dat wel een eigen proces krijgt. Dat kost één tik per stap (*Ga verder*), omdat een browser alleen na een tik een tabblad mag openen. De echte oplossing is een iPhone-app, waar de modellen zonder browserlaag draaien.

- **Het kleine taalmodel is beperkt.** Standaard draait Qwen3-0.6B, omdat het
  grotere model (1,7B) op veel toestellen te veel grafisch geheugen vraagt. In
  een proef kon het kleine model geen actiepunten uit een tekst halen; daarom
  doet die kraal het nu met vaste regels. De andere schrijf-kralen zijn nog
  niet op dezelfde manier getoetst.
- **Taalmodel en *Antwoord geven* vragen WebGPU**: Chrome op Android en
  desktop, Safari 26 of nieuwer.
- **Scan lezen maakt nog leesfouten** bij kleine of dicht gezette letters
  (woorden aan elkaar, "AI" als "Al"). Bij twee volwaardige kolommen naast
  elkaar wordt er niet uitgesneden.
- **Stopwoordjes is alleen getest op opnames zonder stopwoordjes**: de kraal draait en telt nul; of hij een echte "eh" vindt, is hier niet gemeten.
- **Gezichten vervagen is getest op één testfoto met twee gezichten.** Een gezicht dat het model mist, blijft herkenbaar; kijk de bewerkte foto na.
- **Gezichtsherkenning (wie is dit) is bewust niet ingebouwd.** Het Face-model kan dat, maar het levert biometrische gegevens op.
- **Onderwerpen kiest uit een vaste, Engelstalige lijst** en zit er bij
  ambtelijke teksten geregeld naast.
- **Vertalen gaat zin voor zin** en kent geen context ("heer" wordt "Lord").
- **Verslag door Claude is getest tegen een nagebootste API**, niet met een echte sleutel. Organisaties met zero data retention of de Compliance API kunnen de API niet vanuit een browser aanroepen; de kraal meldt dat dan.
- **Maskeren is niet waterdicht.** Redact mist weleens een naam; daarom de controle vóór het versturen.
- **Zoeken is getest op één Nederlands document** met twaalf vragen: de goede
  passage stond bovenaan bij 11 (EmbeddingGemma 2) en 9 (e5), en bij beide
  altijd in de top 3.

## AntBench: losse modellen

| Tabblad | Modellen | Invoer |
|---|---|---|
| Tekst | Redact (persoonsgegevens), Tongue (taal), Emo (emoji), Gist (onderwerpen), Toxic (haatdragende taal) | typen, plakken, bestand (txt/md/html/docx), Delen-menu |
| Audio | Voz (transcriptie), Who (sprekers), Ear (gesproken taal), Clear (opschonen), Uhm (stopwoordjes) | microfoon, audio- of videobestand |
| Beeld | Eye (analyse), Moderator, Face (gezichten vervagen) | camera, foto |
| Tekenen | Shapes (vormherkenning) | een of meer halen op het canvas; ook vinkje, kruis, plus, haak, zigzag en krabbel |
| Vergadering | Voz → Who → Ear/Tongue/Gist/Redact als vaste keten | één opname → notulen (Word, PDF, .md, .srt), geredigeerde versie |
| Project | alle bovenstaande, in één keer | veel bestanden tegelijk (of een map op desktop) |

## Project: batchverwerking met terugschrijven

Noem bestanden `<project>__<naam>.<ext>`; alles met hetzelfde voorvoegsel vóór
de dubbele underscore vormt één project (zonder voorvoegsel: "los"). Per
modaliteit kies je de modellen (standaard foto → Eye, audio → Voz, tekst →
Redact + Gist + Tongue). Het resultaat komt als `<project>__antbench.zip`:

- foto's: kopie `<naam>__tagged.jpg` met de Eye-tags als XMP-trefwoorden
  (dc:subject), beschrijving en een 1–5-ster rating op keeper-score — de
  originele bytes blijven intact, er komt alleen een XMP-segment bij (src/xmp.js);
  niet-JPEG krijgt een `.xmp`-sidecar
- audio: `__transcript.txt` en `__transcript.srt` (met sprekers als Who meedraait),
  `__clear.wav`
- tekst: `__redacted.txt`
- `rapport.md` en `resultaten.json`

## Techniek en bouwen

De Desert Ant-modellen draaien op de Ant Kernels: WebAssembly in een eigen Web Worker per
model (Voz gebruikt WebGPU waar dat sneller is). Alleen op een pagina met de headers COOP en COEP
rekenen ze met meer dan één processorkern; `modules/antbench.nix` in 3n-infra zet die. Elk model laadt pas bij de eerste klik; de gewichten komen met een
SHA-256-controle van Hugging Face. Voz is traag zonder WebGPU.

De app is gewone HTML en JavaScript, gebouwd met Vite, in vier pagina's:
`index.html` (startpagina), `antbench/`, `ketting/` (studio) en `privacy/`. De kralen staan
in `src/ketting/modules.js`: één regel per kraal met wat hij nodig heeft (`in`),
wat hij toevoegt (`out`) en de functie die het werk doet. Een kraal toevoegen is
daar een regel bij zetten.

    npm ci
    npm run dev          # of: npm run build  → dist/

Voor de uitrol op hummingbees.eu bouwt Nix de app (`buildNpmPackage`).

## Bronnen en dank

- [Desert Ant Labs](https://desertant.com): Voz, Who, Ear, Clear, Uhm, Eye, Moderator, Face, Tongue, Gist, Redact, Toxic, Emo, Shapes, Title, Clips (SDK 7.1.1).
- [Tesseract](https://github.com/naptha/tesseract.js) (OCR), [Opus-MT](https://huggingface.co/Helsinki-NLP) via [Transformers.js](https://github.com/huggingface/transformers.js) (vertalen), [Qwen3](https://huggingface.co/Qwen) via [WebLLM](https://github.com/mlc-ai/web-llm) (schrijven), [Piper](https://github.com/rhasspy/piper) en [Supertonic 3](https://github.com/supertone-inc/supertonic) (voorlezen; rekencode naar het MIT-voorbeeld van Supertone, model onder [OpenRAIL-M](https://huggingface.co/supertone-oss-archive/supertonic-3/blob/main/LICENSE) met gebruiksbeperkingen die gebruikers moeten kennen: onder meer geen misleiding, niemand nabootsen zonder toestemming, en bij publiceren vermelden dat de spraak door een computer is gemaakt), [GLiNER](https://github.com/urchade/GLiNER) (eigen labels; model [gliner_multi_pii-v1](https://huggingface.co/urchade/gliner_multi_pii-v1) onder Apache 2.0, ONNX-versie van onnx-community, voor- en nabewerking naar het MIT-pakket [gliner](https://github.com/Ingvarstep/GLiNER.js)), [EmbeddingGemma 2](https://huggingface.co/google/embeddinggemma-2) en [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) (zoeken).
- Michiel Buisman (AI Usecase Explorer, AIbaarAI): de ideeën achter *Willen/mogen/kunnen*, *Checklist* en *Zoeken met bronvermelding*.

## Versie

De versie staat in `package.json` (en gelijk in `default.nix`) en komt via
`__APP_VERSION__` in de voettekst, in `rapport.md`, `resultaten.json` en de
notulen. Bump hem in elke PR die de app verandert; zo is bij een melding van
een gebruiker direct te zien welke versie die draaide.

| Versie | Wat |
|---|---|
| 0.1 | Redact + Tongue |
| 0.2 | 11 modellen in vier tabbladen |
| 0.3 | Project: batch + ZIP met XMP-trefwoorden |
| 0.4 | Vergadering: keten naar notulen |
| 0.5 | Clear-loudness correct gemeten en opgetild (maxGainDB 40); versienummer zichtbaar |
| 0.5.1 | Notulen liepen vast op lange opnames: LUFS-meting geheugenarm, origineel vrijgegeven, fouten zichtbaar |
| 0.5.2 | Sprekers per zin op meerderheid, micro-beurten samengevoegd; Clear uitschakelbaar ter vergelijking |
| 0.5.3 | Herstel: Clear-schakelaar werkte niet (useClear ongedefinieerd) |
| 0.5.4 | Moderator: drempel en policy instelbaar; score uitgelegd als hoogste regio-score |
| 0.5.5 | Vergadering: geheugenpiek bij samenstellen weg (16 kHz, buffers vrij, WAV buiten de ZIP) — tab crashte op telefoon |
| 0.6.0 | Vliegtuigtest: online/offline-indicator, netwerkteller per run, bewijs van lokaal verwerken |
| 0.6.1 | Modelcache in de service worker: modellen overleven herladen en vliegtuigmodus; netwerkteller via de service worker; knoppen voor opslag beschermen en cache wissen |
| 0.6.2 | Vergadering: Clear standaard uit — Voz transcribeert het origineel aantoonbaar beter |
| 0.6.3 | Link naar het GitHub-repo en melding dat de demo-site tijdelijk is (tot 1 december 2026) |
| 0.7.0 | Menukaart `werkbank/`: twaalf klussen van de ambtenaar met per klus een knop naar de demo |
| 0.7.1 | Menukaart: alleen eigen demo's; wat er nog niet is staat op komt |
| 0.8.0 | Ketting `ketting/`: kralen slepen tot een klus, doorgeefpakket, twaalf verhalen; nieuwe kralen OCR (Tesseract), vertalen (Opus-MT), schrijven (Qwen3 via WebLLM), voorlezen (Piper) |
| 0.8.1 | Tekstresultaten opslaan als Word (.docx), PDF of .md — in de ketting per kraal en als verslag, in Vergadering voor de notulen |
| 0.8.2 | Taalmodel: standaard *klein* op telefoons (deviceMemory is in Chrome afgekapt op 8), keuze onthouden; als de GPU het model laat vallen (`mapAsync`/`unmapped`) wordt het model gelost, op *klein* overgeschakeld en één keer opnieuw geprobeerd; bestandsgrootte in kB onder 1 MB |
| 0.9.0 | Ketting loopt logischer: de tekst is de rode draad, label-kralen (taal, onderwerp) laten hem ongemoeid; uitkomst is een logboek dat per kraal toont wat hij kreeg, opleverde en doorgeeft (tussenresultaten verschijnen tijdens het rijgen); taalmodel krijgt opdracht en inhoud gescheiden en geeft nooit meer de opdracht door, lange teksten gaan in delen (contextvenster 4096 tokens); vertalen slaat over als de taal al klopt; taalmodel standaard *klein* op elk toestel |
| 0.10.0 | Nieuwe kralen *Zoeken met bronvermelding* (EmbeddingGemma 2 op WebGPU, anders multilingual-e5-small) en *Antwoord geven*; vraagveld bij de invoer; documentvectoren blijven bewaard voor een volgende vraag. Proef met 12 vragen op een Nederlands besluit: goede passage bovenaan bij 11 (EmbeddingGemma) en 9 (e5), bij beide altijd in de top 3 |
| 0.10.1 | Scan lezen: telefoonfoto eerst klaarmaken (rechtop, hooguit 2600 px, grijs, schaduw vlak trekken, contrast oprekken) zodat ruis en schaduw niet als letters worden gelezen; zekerheid van de herkenning erbij, met een waarschuwing onder 70 % |
| 0.10.2 | Actiepunten werkt met vaste regels in plaats van het taalmodel (Qwen3-0.6B zei in een proef bij elke tekst "geen actiepunten" of verzon ze); Transcriberen deelt per spreker in als Sprekers al gedraaid heeft; taalmodel laadt de 32-bit-uitvoering als de GPU geen shader-f16 kan |
| 0.10.3 | Scan lezen in twee stappen: eerst bepalen waar het tekstblok staat, dan alleen dat blok lezen (buurkolommen, randen en stippellijnen vallen weg); losse tekens aan de regelranden weg, afgebroken woorden weer heel, regels samengevoegd tot alinea's. Op een echte krantenfoto: van een kolom vol flarden naar lopende tekst met een handvol leesfouten |
| 0.10.4 | Scan lezen: alinea's ook goed op een scheve foto (inspringing gemeten tegen de regels eromheen), koppen als eigen alinea, linkerrand van het tekstblok strakker zodat een stippellijn naast de kolom niet meekomt, afbreekstreepjes in alle vormen weggewerkt |
| 0.11.0 | Nieuwe kraal *Verslag door Claude* (Anthropic API met eigen sleutel, keuze Opus 5.5 of Fable 5.2, projectcontext en sjabloon met voorbeeld, controle vóór versturen) en *Namen terugzetten* (lokaal); verhaal *Overleg → verslag met Claude*; koppen en tabellen worden in de uitkomst opgemaakt |
| 0.12.0 | Desert Ant SDK 5.0.0 (was 4.3.0): nieuwe gewichten voor Eye en Moderator, nieuw Shapes-model (meerdere halen, zes tekens). Nieuwe kralen *Stopwoordjes* (Uhm), *Haatdragende taal?* (Toxic) en *Gezichten vervagen* (Face-detector); dezelfde drie als knop in AntBench; Toxic en Uhm kiesbaar in Project |
| 0.12.1 | Maskeren geeft dezelfde naam overal hetzelfde nummer en maskeert ook vindplaatsen die het model oversloeg; Claude krijgt uitleg over de plaatshouders en schrijft er niet meer over; Word en PDF vermelden in de voetregel dat het verslag via Anthropic is gemaakt; hint op de kaart *Verslag door Claude* dat de namen in *Namen terugzetten* staan |
| 0.13.0 | Gebruikersscherm voor de telefoon: een ketting als eenvoudige pagina met alleen invoer, start en resultaat, onder elkaar (*Deel voor gebruikers* in de studio); het paneel van *Verslag door Claude* klapt in zodra de sleutel is ingesteld |
| 0.14.0 | Archief: elke run wordt op het toestel bewaard en is terug te halen met invoer, stappen en resultaat; opnieuw draaien vanaf een stap (*Verslag opnieuw maken*); ZIP-export en -import per sessie; bewaartermijn (standaard 30 dagen) en *Alles wissen* |
| 0.14.1 | Zuinig met geheugen (vanzelf aan op iPhone en iPad): transcriberen draait in een eigen worker die daarna stopt, zodat het geheugen van Voz (±1,2 GB) vrij is voordat het volgende model laadt; kleine modellen worden na hun stap vrijgegeven; de gedecodeerde opname wordt losgelaten zodra geen stap hem meer nodig heeft |
| 0.15.0 | Voorlezen: stemkeuze met Nathalie (Vlaams) als standaard en de stem van het toestel als alternatief. Spoor: valt de pagina weg tijdens het rijgen (iPhone), dan laat de volgende keer een melding zien bij welke stap, met toestelgegevens om door te sturen; zonder inhoud van de invoer |
| 0.16.0 | Nieuwe kraal *Stopwoordjes wegknippen* en verhaal *Opname zonder eh's*; opnemen van *dichtbij* of *zaal of vergadertafel* (zonder ruisonderdrukking en automatisch volume); iPhone en iPad: de kleine modellen laden vóór het transcriptiemodel, dat weer in de pagina zelf draait (in een worker viel de pagina daar weg bij de eerste inferentie) |
| 0.16.1 | iPhone en iPad: het transcriptiemodel draait in een pagina waar niets anders geladen is; daarna bewaart de ketting de tussenstand, herlaadt de pagina en gaat vanzelf verder bij de volgende stap. Vooraf laden van de kleine modellen (0.16.0) gaf daar *Out of memory* en is vervallen |
| 0.16.2 | iPhone en iPad: één model per pagina. De pagina herlaadt vóór elke kraal die een model nodig heeft als er al een geladen is, en gaat vanzelf verder (op de iPhone viel de pagina ook weg bij *Maskeren* na *Sprekers*). *Namen terugzetten* geeft geen fout meer als er niets gemaskeerd hoefde te worden |
| 0.16.3 | Stond de pagina nog open tijdens een nieuwe uitrol, dan mislukte het laden van een model met *Failed to fetch dynamically imported module*. De ketting bewaart nu de tussenstand, herlaadt de pagina (die dan de nieuwe versie is) en gaat verder bij dezelfde stap; de andere pagina's melden dat verversen nodig is |
| 0.16.4 | *Stopwoordjes wegknippen*: keuze hoe streng er geknipt wordt (voorzichtig, gewoon, ruim), met *gewoon* als standaard omdat er met *voorzichtig* veel eh's bleven staan; het verhaal *Opname zonder eh's* knipt nu eerst en transcribeert daarna; lange regels in de kaarten breken af op een telefoon |
| 0.16.5 | *Verslag door Claude*: het transcript gaat met tijden naar Claude en het verslag sluit af met *Te controleren*; strengere opdracht tegen het gladstrijken van verkeerd verstane passages; nieuwe velden *Woordenlijst* (gaat mee naar Claude) en *Namenlijst* (blijft op het toestel: die namen worden altijd gemaskeerd, ook verhaspeld, en Claude krijgt alleen de rol); het kettingverslag zegt niet meer *alles op dit toestel* als er een kraal uit *Buiten het toestel* in zit, maar noemt die zelf gekozen kraal |
| 0.16.6 | iPhone en iPad: na het herladen tussen twee modellen wacht de ketting acht seconden voordat het volgende model laadt, en de pagina meldt vooraf dat ketens met meer dan één model daar nog vaak vastlopen |
| 0.17.0 | iPhone en iPad: elke stap met een model loopt in een eigen tabblad. Na zo'n stap verschijnt een knop *Ga verder*; met één tik gaat de ketting door in een nieuw tabblad, dat een eigen proces en dus eigen geheugen krijgt. Herladen en wachten (0.16.1 t/m 0.16.6) zijn vervallen: de pagina viel daar zelfs weg terwijl hij stil stond te wachten |
| 0.17.1 | iPhone: het nieuwe tabblad kon de opname niet lezen (*The object can not be found here*). Bestanden gaan nu als ruwe bytes de browseropslag in in plaats van als bestand-verwijzing; dat geldt ook voor het archief |
| 0.17.2 | iPhone en iPad: een m4a was in de bestandskiezer grijs en niet te kiezen. De beperking op bestandssoort is daar weggehaald; elders staan de gangbare geluidssoorten nu bij naam |
| 0.18.0 | Verhuisd naar hummingbees.eu, in de wortel in plaats van onder `/antbench/`. Privacyverklaring op `/privacy/`. Desert Ant-pakketten naar 6.0.1 |
| 0.19.0 | Huisstijl Hummingbees (logo-richting A, honing en inkt, Fredoka uit de eigen bundel) op alle pagina's. Taalknop NL/EN (`src/i18n.js`): koppen, tabbladen en voetteksten in het Engels, privacyverklaring helemaal. De rest volgt |
| 0.20.0 | De raat: zijcellen. Met ⑂ op een kraal of cel tak je af naar een zijcel die een tussenresultaat oplevert; met ＋ laat je een cel uit meer bronnen putten (samenvoegen, verschillende teksten komen onder elkaar met een kop per bron). Zijcellen lopen na de hoofdtak, één voor één; een mislukte zijcel stopt de rest niet. Zit in de link (`&z=`), het archief en de tussenstand op iPhone |
| 0.21.0 | Engelse versie: alle kralen, verhalen, het ketting-scherm, de menukaart en de AntBench-tabbladen in het Engels (taalknop rechtsboven, of `?lang=en`). Wisselen herlaadt de pagina; de ketting blijft staan. Kralen die schrijven (Samenvatten, B1, Checklist, Antwoord geven) antwoorden nog in het Nederlands. |
| 0.22.0 | Korf in plaats van ketting: werkbijen in de zeshoekige vakjes van een korf. Een bij haalt honing (gegevens) uit zijn buurvakje links, anders erboven; met ＋ kies je zelf extra bronnen (samenvoegen) of haal je er een weg. Bijen slepen naar elk vakje, of met ‹ ˄ ˅ › één vakje verplaatsen. Een korf deel je als link (`#korf=`) of als bestand (`.korf.json`, Bewaar korf / Open korf). Oude kettinglinks (`#k=`, `#z=`), verhalen en het archief openen als korf. |
| 0.39.0 | Maskeren geeft codes met een hash per stuk (`[VOORNAAM-7F3A]`) in plaats van volgnummers, gelijk aan de iPhone-app. De vaste regels draaien standaard mee bij *Persoonsgegevens maskeren*; bij overlappende vondsten blijft er geen halve naam meer staan. *Namen terugzetten* herkent codes ook zonder haken of in kleine letters en meldt onbekende en niet gebruikte codes. Nieuwe bij *Verslag via de Claude-app* (kopiëren en terugplakken, zonder API-sleutel) met eigen verhaal. Stukken in het archief met volgnummers blijven werken. |
| 0.38.0 | Cohere Transcribe 2 Nano is geen testbij meer: *Transcriberen (Cohere)* staat bij Luisteren naast Voz. Alle 14 talen te kiezen, vaste verbeteringen zoals bij Voz, en hij geeft zijn geheugen vrij als *zuinig* aanstaat. Links, korfbestanden en archief met de oude testbij blijven werken. Geprobeerd op Android (heel goed bij opnames van dichtbij); op een iPhone nog niet. |
| 0.37.0 | Desert Ant-pakketten van 6.1.0 naar 7.1.1: geen LiteRT meer maar hun eigen rekenkern (Ant Kernels, `ant-web`), elk model in een eigen worker, en opruimen werkt nu ook voor Voz. Daarvoor moet de site afgeschermd draaien (COOP `same-origin`, COEP `require-corp`). Modellen van Desert Ant worden na deze versie eenmalig opnieuw opgehaald. Studio: elke bij waar iets in te stellen valt heeft een knop ⚙ met instellingen en, waar het model dat aankan, eigen context of aanwijzing; ze gaan mee in de link (`.o…` achter het vakje), het korfbestand en het archief, en staan bij de uitkomst. Nieuwe bijen: *Titel en omschrijving* (Title), *Beste fragmenten* (Clips); testbijen Cohere Transcribe 2 Nano en Granite 4.0 1B. De modellen zelf zijn met deze versie nog niet in een echte browser gedraaid. |
| 0.34.0 | Knop *Nieuws* in de kop van de startpagina: in één keer naar het overzicht van nieuws en onderzoek. |
| 0.36.0 | Transcriberen leest een audiobestand in stukjes in plaats van het eerst helemaal uit te pakken; dat scheelt geheugen, vooral bij lange opnames en op de iPhone. Een opname wordt pas uitgepakt als een ander model (Sprekers, Taal, Opschonen, Stopwoordjes) dat nodig heeft, of als de browser het bestand niet in stukjes kan lezen. Het tabblad Vergadering is niet veranderd. Op een echte iPhone nog niet getest. |
| 0.35.0 | Nieuws: je kiest de volgorde. Standaard staat bovenaan wat het laatst op Hummingbees is geplaatst (nieuw veld `added` per bericht; ontbreekt het, dan geldt de datum van de bron); de andere keuze is de datum van de bron. Een bericht dat later is geplaatst dan de bron verscheen, zegt dat erbij. |
| 0.33.0 | Nieuwe voorbeeldkorf *Scan voorlezen* (Scan lezen → Voorlezen), bovenaan op de startpagina en als eerste verhaal in de studio. |
| 0.32.0 | Desert Ant-pakketten van 6.0.1 naar 6.1.0 (geen wijziging in de koppeling; een vrijgegeven model ruimt nu ook zijn registratie in de kern op). Nieuws: derde soort *Hummingbees* (wat de site zelf verandert of overneemt), en een bericht van elders kan het merk *In Hummingbees* krijgen (veld `hummingbees`). Testbijen: Qwen2.5 0.5B erbij, en vijf kandidaten uit het nieuws die nog niet in de browser draaien staan er met het label *komt* en met wat er ontbreekt (Cohere Transcribe 2 Nano, TranscribePsy2, Parakeet Redux, MobileLLM-R2, Atlantic Lite). |
| 0.31.0 | Nieuwspagina `/nieuws/`: nieuws en onderzoek over kleine modellen, met filter, per bericht de feiten uit de bron en apart *Voor de korf*. De berichten staan in `nieuws/items.json` en worden dagelijks vervangen, los van de bouw. De startpagina toont de drie nieuwste. |
| 0.30.0 | Nieuwe startpagina: uitleg met platen, twee ingangen (AntBench en Studio) en *Kies een korf* met vier voorbeelden en je eigen korven uit een korfbestand. AntBench staat nu op `/antbench/`; oude links (`/#vergadering`, de deel-ingang) gaan vanzelf door. De pagina met de twaalf klussen (`/werkbank/`) is weg. Een gebruikerslink kan een eigen titel meekrijgen (`&n=`). |
| 0.29.0 | Licht en donker thema met een keuze in de kop (auto volgt het toestel; de keuze wordt per browser onthouden en geldt op alle pagina's). De korf heeft een eigen achtergrond waarop de lege vakjes ook in het lichte thema goed te zien zijn, met draden tussen de vakjes en pulsjes die erlangs lopen; die staan stil voor wie minder beweging heeft ingesteld. |
| 0.28.0 | *Eigen labels zoeken* na de eerste proef (GLiNER vond niets): drempel en model (klein of volledig) in te stellen, Engelse standaardlabels, en de uitkomst toont waar GLiNER het zekerst over was. Nieuwe vaste regels voor datums in cijfers en voor het nummer na zaaknummer, dossiernummer of kenmerk. |
| 0.27.2 | Voorlezen: van Supertonic 3 blijven drie stemmen over na de proef van Rick, met een naam: Emma (vrouw 5), Lucas (man 1) en Noah (man 5). Nathalie (Vlaams) staat als voorkeur in de lijst en blijft de standaard. |
| 0.27.1 | Korf: het invoerblok staat boven de korf. De hulptekst over de taalmodellen is weg (de namen staan in de tooltip); *Taalmodel* verschijnt alleen als er een schrijvende bij in de korf staat, *Zuinig met geheugen* alleen bij meer dan één bij met een model, en de melding over WebGPU alleen als die ontbreekt. |
| 0.27.0 | Korf: onder de status staat tijdens een run live welke sites gebruikt worden, per site hoeveel bestanden opgehaald en hoeveel uit de modelcache (met MB waar de site de grootte meegeeft), en het laatste bestand. Mislukte verzoeken staan in rood. |
| 0.26.0 | *Eigen labels zoeken* werkt: vaste regels voor BSN (elfproef), IBAN, kenteken, postcode, e-mail en telefoon, en GLiNER voor labels die je zelf opgeeft. Vult het pakket van *Persoonsgegevens maskeren* aan, zodat *Namen terugzetten* ook deze vondsten terugzet. |
| 0.25.2 | Korf: het regeltje "uit: …" blijft op één regel (met … en de hele lijst als tooltip) en loopt niet meer over de tekst eronder. Een bij die aan het werk is, zegt dat in zijn vakje. |
| 0.25.1 | Schrijvende bijen herhalen zich niet meer: een milde herhalingsstraf (1,1) en een filter dat alinea's en lijstregels weghaalt die al eerder in het antwoord stonden. Phi-4 mini uit de testbijen (proef Rick: 220 s, tot 12 GB geheugen, zes keer dezelfde alinea). |
| 0.25.0 | Voorlezen met *Supertonic 3* (Supertone, 99M parameters, 31 talen waaronder Nederlands): tien stemmen naast Nathalie, te kiezen bij de invoer. Draait in de browser op de grafische kaart of de processor en levert een wav. Het model (±400 MB, OpenRAIL-M) komt bij het eerste gebruik van Hugging Face, vastgezet op een revisie, en blijft in de modelcache. |
| 0.24.1 | Testbijen na de eerste proef: Qwen3 1.7B (liet de browser crashen op een laptop met 16 GB) en LFM2.5 1.2B (traag laden, zwak Nederlands) eruit; MiniCPM5 2B en Gemma 3 1B (allebei goed) vooraan. Vier nieuwe testbijen van dezelfde orde: Gemma 2 2B, Llama 3.2 1B en 3B, Qwen2.5 1.5B. Het verhaal *Kleine modellen vergelijken* heeft er nu twaalf (sinds 0.25.1 elf), vier per rij. Bij de invoer kies je de opdracht voor alle testbijen tegelijk: samenvatten, compact (3 zinnen), actiepunten, vijf kernpunten, B1, titel, of een eigen opdracht. |
| 0.24.0 | Nieuwe bij *Krantenkolommen* vóór *Scan lezen*: vindt op een krantenfoto de kop, de kolommen en de goot ertussen (ook scheef), en toont de indeling. *Scan lezen* leest dan kolom voor kolom in leesvolgorde; op gebogen papier knipt hij elke kolom in stukjes en zet die apart recht. Nieuw verhaal *Krantenknipsel* (kolommen → scan lezen → samenvatten). |
| 0.23.0 | De korf is een kaart: slepen om te schuiven, zoomen met wieltje, knijpen of − ＋ ⌂; uitzoomen laat lege rijen boven en onder zien. Pijltjes en knoppen verschijnen na een tik op een bij. Schrijvende bijen antwoorden in de taal van de interface. Testbijen: tien kleine taalmodellen uit WebLLM 0.2.89 (Qwen3.5 0.8B/2B, LFM2.5 1.2B, Gemma 3 1B, MiniCPM5 2B, Gemma 4 E2B, SmolLM3 3B, Ministral 3 3B, Phi-4 mini, Qwen3 1.7B) die elk samenvatten, en het verhaal *Kleine modellen vergelijken* met alle tien naast elkaar. |

Verandert `package-lock.json`, zet dan `npmDepsHash` in `default.nix` opnieuw
(`nix run nixpkgs#prefetch-npm-deps -- package-lock.json`).
