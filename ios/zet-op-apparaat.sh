#!/bin/bash
# Zet de app op een aangesloten iPhone of iPad waarop een nieuwere iOS-versie staat dan deze Xcode kent (iOS 27 bij
# Xcode 26.3). Xcode kan daar niet op debuggen, maar een ondertekende app installeren kan los daarvan.
# Vooraf: maak-project.sh gedraaid, en in Xcode bij Signing & Capabilities je team gekozen.
set -euo pipefail
cd "$(dirname "$0")"
stop() { echo; echo "GESTOPT: $1" >&2; exit 1; }
log=.lokaal/bouw.log

[ -d Hummingbees.xcodeproj ] || stop "maak eerst het project met ./maak-project.sh"
team=$(sed -n 's/.*DEVELOPMENT_TEAM = "\{0,1\}\([A-Z0-9]\{10\}\)"\{0,1\};.*/\1/p' Hummingbees.xcodeproj/project.pbxproj | head -1)
[ -n "$team" ] || stop "kies in Xcode bij Signing & Capabilities eerst je team"

# Het toestelnummer komt van de USB-aansluiting, want Xcode kent een te nieuw apparaat misschien niet.
udid=$(system_profiler SPUSBDataType 2>/dev/null | awk '/^ *(iPhone|iPad):/{t=1} t && /Serial Number:/ && !k{print $3; k=1}')
[ -n "$udid" ] || stop "geen iPhone of iPad gevonden; sluit hem aan met een kabel, ontgrendel hem en tik op Vertrouw"
case "$udid" in *-*) ;; *) [ ${#udid} -eq 24 ] && udid="${udid:0:8}-${udid:8}" ;; esac
echo "Apparaat gevonden. Bouwen duurt op een oudere Mac een kwartier of langer..."

bouw() {
  xcodebuild build -project Hummingbees.xcodeproj -scheme Hummingbees -configuration Release -destination "$1" \
    -derivedDataPath .lokaal/dd -allowProvisioningUpdates -allowProvisioningDeviceRegistration -quiet >"$log" 2>&1
}
# Met het apparaat als doel meldt Xcode het aan bij je team. Lukt dat niet, dan bouwen voor elk apparaat.
bouw "id=$udid" || bouw "generic/platform=iOS" || { grep -E 'error:' "$log" | sort -u | head -10; stop "het bouwen mislukte; alles staat in ios/$log"; }

app=.lokaal/dd/Build/Products/Release-iphoneos/Hummingbees.app
profiel=$(security cms -D -i "$app/embedded.mobileprovision" 2>/dev/null || true)
[[ "$profiel" == *"$udid"* ]] || stop "de app is gebouwd, maar dit apparaat is niet aangemeld bij je Apple-team"

if xcrun devicectl device install app --device "$udid" "$app" >>"$log" 2>&1; then
  echo "KLAAR: de app staat op het apparaat."
  exit 0
fi
rm -rf .lokaal/ipa && mkdir -p .lokaal/ipa/Payload
cp -R "$app" .lokaal/ipa/Payload/
(cd .lokaal/ipa && zip -qry Hummingbees.ipa Payload)
cp .lokaal/ipa/Hummingbees.ipa "$HOME/Desktop/Hummingbees.ipa"
echo "KLAAR: Hummingbees.ipa staat op je bureaublad. Open Finder, klik links op je apparaat en sleep het bestand erop."
