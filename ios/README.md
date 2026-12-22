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

1. Nodig: Xcode 26, dus macOS 15.6 of nieuwer. Loopt de iPhone op een nieuwere iOS dan Xcode kent, neem dan de nieuwste
   Xcode; vanaf Xcode 26.4 vraagt die macOS 26.2. Een Mac Pro uit 2019 of 2023 kan dat, een oudere niet.
2. `brew install xcodegen`, en in deze map `xcodegen generate && open Hummingbees.xcodeproj`.
3. Xcode > Settings > Accounts: log in met je Apple-account.
4. Kies bij het doel *Hummingbees* > *Signing & Capabilities* je eigen naam (*Personal Team*). Is de bundel-id bezet,
   maak hem dan uniek.
5. Sluit de iPhone aan, zet daarop *Ontwikkelaarsmodus* aan (Instellingen > Privacy en beveiliging), kies hem boven in
   Xcode en druk op ▶.
6. Vertrouw jezelf op de iPhone bij Instellingen > Algemeen > VPN- en apparaatbeheer.

Voor een eigen test is geen API-sleutel nodig.

**Demo en delen, via TestFlight.** Nodig: een betaald account bij het Apple Developer Program en een gratis API-sleutel
van [platform.desertant.com](https://platform.desertant.com), soort *iOS or desktop*. De sleutel hoort in
`ios/Secrets.xcconfig` (staat niet in git): `DAL_API_KEY=dal_...` Ondertekenen en uploaden is nog niet ingericht.
