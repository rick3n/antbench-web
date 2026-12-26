# Hummingbees voor iPhone

Bijen die op het toestel werken en in een route aan elkaar doorgeven:

- **Opname naar verslag:** transcriberen (Voz), sprekers herkennen (Who), namen verbergen, verslag schrijven, namen terugzetten.
- **Opname naar actiepunten:** transcriberen, sprekers herkennen en actiepunten zoeken, helemaal op het toestel.
- **Opname naar transcript:** alleen transcriberen en sprekers herkennen; er gaat niets naar een taalmodel.
- **Fotoscan naar nette tekst:** scan lezen (Vision van Apple), namen verbergen, tekst verbeteren, namen terugzetten.
- Transcriberen, scan lezen, namen verbergen en actiepunten zoeken werken ook los.

**Een opname** maak je in de app zelf (ook met het scherm op slot), deel je vanuit Dictafoon met Hummingbees of kies je uit
Bestanden. De app kan niet zelf in Dictafoon kijken; dat staat iOS geen enkele app toe.

**Het transcript** staat per spreker in blokken van ongeveer twintig seconden, met tijden. Tik op een blok om het te horen
en op een spreker om hem een naam te geven; die naam gaat niet naar een taalmodel. Who is een bètamodel dat Desert Ant
alleen op Engelse opnames heeft gemeten en houdt per stuk van vijf minuten hooguit vier stemmen uit elkaar.

**Actiepunten** zoekt Apple Intelligence of Ministral per stuk van het gesprek. Het model moet bij elk punt de letterlijke zin geven; staat
die niet in het transcript, dan komt het punt onder *Te controleren*. Toezeggingen ("dan stuur ik") die het model oversloeg, staan
onder *Misschien ook*. Zonder taalmodel op het
toestel gelden de vaste regels van `src/ketting/modules.js`.

**Namen verbergen** vervangt elk persoonsgegeven door een code zoals `[VOORNAAM-7F3A]`. De code is het begin van een
HMAC-SHA256 met een willekeurige sleutel per stuk, zodat hij niet met een namenlijst terug te rekenen is. Redact van Desert
Ant zoekt namen en adressen; vaste regels vinden BSN, IBAN, kenteken, postcode, e-mail, telefoon, datum en zaaknummer
(dezelfde als in `src/ketting/eigenlabels.js`); een eigen namenlijst bij Instellingen gaat altijd mee. Geen van drieën is
waterdicht, dus lees de tekst na voordat hij weggaat.

**Het taalmodel** ziet alleen de tekst met codes. Bij Instellingen kies je wie schrijft:

- **Claude-app (standaard):** je kopieert opdracht en tekst naar de Claude-app en plakt het antwoord terug. Geen API-sleutel.
- **Claude (API):** met een eigen sleutel gaat het vanzelf, nadat je de tekst hebt gezien en akkoord geeft.
- **Apple Intelligence:** op het toestel (iOS 26 en een geschikt toestel).
- **Ministral 3 3B:** op het toestel, ook zonder Apple Intelligence. Eerst laden bij Instellingen (1,8 GB).
- **VLAM:** het platform van SSC-ICT voor de Rijksoverheid, met eigen adres, model en sleutel. Niet getest met de echte dienst.

De app wisselt nooit vanzelf. **Het archief** bewaart opname, tekst en codes op het toestel, niet in een reservekopie. Je
kunt de app dus sluiten terwijl Claude schrijft. Van een scan wordt alleen de tekst bewaard.

**Modellen vooraf laden** kan bij Instellingen: tik op een model om het op te halen en nog eens om het te verwijderen. Zo
staat een toestel klaar voor een demo. De modellen staan buiten de cachemap, zodat iOS ze niet zelf opruimt.

De opname, de scan en de lijst met namen verlaten het toestel niet. De modellen van Desert Ant komen de eerste keer van
Hugging Face en de SDK stuurt een licentieverzoek naar Desert Ant.

Vereist iOS 18 of nieuwer.

## Bouwen

Met Xcode 26 en [xcodegen](https://github.com/yonaskolb/XcodeGen):

    cd ios && xcodegen generate && open Hummingbees.xcodeproj

GitHub bouwt de app bij elke PR die `ios/` raakt en draait in de simulator de routes, met een nagebootst taalmodel, een
gesprek met twee stemmen van ruim een uur, vijf keer dezelfde opname en Ministral op de processor. Apple Intelligence en Claude zelf worden daar niet getest.
De simulator zegt niets over het geheugen of de snelheid van een echte iPhone.

## Op een iPhone zetten

**Eerste test, met een eigen Mac en een gratis Apple-account.** De app verloopt na zeven dagen; daarna zet je hem er
opnieuw op.

1. Zet Xcode uit de App Store op de Mac. Xcode 27 vraagt een Mac met Apple-chip en macOS 26.6. Een Intel-Mac
   met macOS 15.6 of nieuwer neemt Xcode 26.3 van [developer.apple.com/download/all](https://developer.apple.com/download/all/).
   Open Xcode één keer en laat hem het iOS-onderdeel ophalen.
2. Plak in Terminal:

       cd ~
       git clone https://github.com/rick3n/antbench-web.git
       antbench-web/ios/maak-project.sh

   Het script maakt het project en opent Xcode. Het past in een eigen kopie van de SDK twee regels aan die de compiler
   van Xcode 26.3 niet aankan; Desert Ant staat dat toe voor eigen tests, niet voor een versie die je uitbrengt.
3. Xcode > Settings > Accounts: log in met je Apple-account.
4. Kies bij het doel *Hummingbees* > *Signing & Capabilities* je eigen naam (*Personal Team*). Is de bundel-id bezet,
   maak hem dan uniek.
5. Sluit de iPhone aan, zet daarop *Ontwikkelaarsmodus* aan (Instellingen > Privacy en beveiliging), kies hem boven in
   Xcode en druk op ▶.
6. Vertrouw jezelf op de iPhone bij Instellingen > Algemeen > VPN- en apparaatbeheer.

Staat er iOS of iPadOS 27 op het apparaat, dan ondersteunt Xcode 26.3 dat niet en werkt ▶ niet betrouwbaar. Zo ging het
goed op een iPad met iPadOS 27.2.1:

1. Doe stap 1 tot en met 4 hierboven en sluit het apparaat aan.
2. Kies het apparaat boven in Xcode en zet *Automatically manage signing* uit en weer aan. Daarmee meldt Xcode het
   apparaat aan bij je team; zonder die stap komt de fout *Your team has no devices*.
3. Zet de ontwikkelaarsmodus aan. Staat die uit, dan weigert het apparaat de app zonder reden te noemen.
4. Draai `ios/zet-op-apparaat.sh` en doe daarna stap 6 hierboven.

Lukt aanmelden niet, dan maakt het script een niet-ondertekende `Hummingbees-los.ipa` voor een programma als
[Sideloadly](https://sideloadly.io). Die weg is niet getest.

Voor een eigen test is geen API-sleutel nodig.

**Demo en delen, via TestFlight.** Nodig: een betaald account bij het Apple Developer Program en een gratis API-sleutel
van [platform.desertant.com](https://platform.desertant.com), soort *iOS or desktop*. De sleutel hoort in
`ios/Secrets.xcconfig` (staat niet in git): `DAL_API_KEY=dal_...` Ondertekenen en uploaden is nog niet ingericht.
