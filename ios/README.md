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

1. Een betaald account bij het Apple Developer Program, voor TestFlight. Met een gratis account en een Mac kan het ook,
   maar dan verloopt de app na zeven dagen.
2. Een gratis API-sleutel van [platform.desertant.com](https://platform.desertant.com), soort *iOS or desktop*.
   Zet hem in `ios/Secrets.xcconfig` (staat niet in git): `DAL_API_KEY=dal_...`
3. Ondertekenen en uploaden naar TestFlight. Die stap is nog niet ingericht.
