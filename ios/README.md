# Hummingbees voor iPhone

Een kleine app: kies een audiobestand, Voz zet het op het toestel om in tekst, en je kopieert of deelt de tekst.
De app gebruikt de Swift-versie van Voz en loopt niet in een browser, dus de geheugengrens van een tabblad geldt niet.
Voz leest een opname in stukken. De opname verlaat het toestel niet; het model komt de eerste keer van Hugging Face
en de SDK stuurt een licentieverzoek naar Desert Ant.

Vereist iOS 18 of nieuwer.

## Bouwen

Met Xcode 26 en [xcodegen](https://github.com/yonaskolb/XcodeGen):

    cd ios && xcodegen generate && open Hummingbees.xcodeproj

GitHub bouwt de app bij elke PR die `ios/` raakt en transcribeert in de simulator vijf keer hetzelfde bestand.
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

Staat er iOS of iPadOS 27 op het apparaat, dan kan Xcode 26.3 er niet op debuggen. Doe dan stap 1 tot en met 4 en draai
in plaats van stap 5 `ios/zet-op-apparaat.sh`: dat bouwt, ondertekent en installeert de app, of zet `Hummingbees.ipa`
op je bureaublad om in Finder op het apparaat te slepen. Kan Xcode het apparaat niet bij je gratis team aanmelden, dan
komt er een niet-ondertekende `Hummingbees-los.ipa`, te installeren met [Sideloadly](https://sideloadly.io).

Voor een eigen test is geen API-sleutel nodig.

**Demo en delen, via TestFlight.** Nodig: een betaald account bij het Apple Developer Program en een gratis API-sleutel
van [platform.desertant.com](https://platform.desertant.com), soort *iOS or desktop*. De sleutel hoort in
`ios/Secrets.xcconfig` (staat niet in git): `DAL_API_KEY=dal_...` Ondertekenen en uploaden is nog niet ingericht.
