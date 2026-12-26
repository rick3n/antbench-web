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
  local doel=$1; shift
  xcodebuild build -project Hummingbees.xcodeproj -scheme Hummingbees -configuration Release -destination "$doel" \
    -derivedDataPath .lokaal/dd -quiet "$@" >"$log" 2>&1
}
maak_ipa() {
  rm -rf .lokaal/ipa && mkdir -p .lokaal/ipa/Payload
  cp -R "$app" .lokaal/ipa/Payload/
  (cd .lokaal/ipa && zip -qry Hummingbees.ipa Payload)
  cp .lokaal/ipa/Hummingbees.ipa "$HOME/Desktop/$1"
}
app=.lokaal/dd/Build/Products/Release-iphoneos/Hummingbees.app
# Met het apparaat als doel meldt Xcode het aan bij je team. Kent Xcode het apparaat niet, dan lukt dat niet; de app komt
# dan zonder ondertekening op het bureaublad, voor een programma dat zelf aanmeldt en ondertekent (zie README.md).
if ! bouw "id=$udid" -allowProvisioningUpdates -allowProvisioningDeviceRegistration; then
  cp "$log" .lokaal/bouw-apparaat.log
  echo "Xcode kan de app niet voor dit apparaat ondertekenen:"
  grep -iE 'error:|unavailable|not supported|ineligible' "$log" | sort -u | head -4 | cut -c1-300 || true
  echo "Ik bouw hem nu zonder ondertekening..."
  bouw "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO || { grep -E 'error:' "$log" | sort -u | head -10; stop "het bouwen mislukte; alles staat in ios/$log"; }
  maak_ipa Hummingbees-los.ipa
  echo; echo "KLAAR: Hummingbees-los.ipa staat op je bureaublad, nog niet ondertekend."
  exit 0
fi
profiel=$(security cms -D -i "$app/embedded.mobileprovision" 2>/dev/null || true)
[[ "$profiel" == *"$udid"* ]] || stop "de app is gebouwd, maar dit apparaat is niet aangemeld bij je Apple-team"

codesign --verify --deep --strict "$app" 2>.lokaal/codesign.log || { cat .lokaal/codesign.log; stop "de ondertekening van de app klopt niet"; }

xcrun devicectl device info details --device "$udid" >.lokaal/apparaat.log 2>&1 || true
modus=$(sed -n 's/.*developerModeStatus: *//p' .lokaal/apparaat.log | head -1)
echo "Ontwikkelaarsmodus volgens de Mac: ${modus:-onbekend}"
[ "$modus" != disabled ] || stop "zet eerst de ontwikkelaarsmodus aan: Instellingen > Privacy en beveiliging, helemaal onderaan"

if xcrun devicectl device install app --device "$udid" "$app" >.lokaal/installatie.log 2>&1; then
  versie=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Info.plist")
  # Opnieuw starten, zodat niet nog de vorige versie openstaat. Dat lukt alleen als het apparaat ontgrendeld is.
  xcrun devicectl device process launch --device "$udid" --terminate-existing eu.hummingbees.voz >.lokaal/start.log 2>&1 || true
  echo "KLAAR: versie $versie staat op het apparaat. In de app staat het versienummer onderaan bij Instellingen."
  xcrun devicectl device info apps --device "$udid" 2>/dev/null | grep -i hummingbees | sed 's/^/Op het apparaat gevonden: /' || true
  exit 0
fi
echo "Rechtstreeks installeren lukte niet:"
grep -vE '^ *$' .lokaal/installatie.log | tail -15 | cut -c1-300
maak_ipa Hummingbees.ipa
echo; echo "Hummingbees.ipa staat op je bureaublad. Lukt slepen in Finder ook niet, stuur dan een foto van deze meldingen."
