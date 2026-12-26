#!/bin/bash
# Maakt Hummingbees.xcodeproj op een Mac met Xcode 26.3 (Intel) en opent het.
# De Swift-compiler van Xcode 26.3 krijgt twee regels van desert-ant-core niet doorgerekend ("unable to type-check
# this expression in reasonable time"). Daarom gebruikt dit script een eigen kopie waarin die twee regels dezelfde
# berekening met uitgeschreven types doen. Alleen voor eigen tests: wat je uitbrengt gebruikt de SDK zoals gepubliceerd.
set -euo pipefail
cd "$(dirname "$0")"
versie=$(sed -n 's/^ *exactVersion: *//p' project.yml)
mkdir -p .lokaal

if [ ! -x .lokaal/xcodegen/bin/xcodegen ]; then
  curl -fsSL -o .lokaal/xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip
  unzip -qo .lokaal/xcodegen.zip -d .lokaal
fi

sdk=.lokaal/$versie/desert-ant-core
if [ ! -f "$sdk/.aangepast" ]; then
  rm -rf "$sdk"
  git -c advice.detachedHead=false clone -q --depth 1 --branch "v$versie" https://github.com/Desert-Ant-Labs/desert-ant-core.git "$sdk"
  git -C "$sdk" apply "$PWD/xcode-26.3.patch"
  touch "$sdk/.aangepast"
fi

# Hetzelfde project, maar met de eigen kopie in plaats van het pakket van GitHub.
sed -e "s|^    url: .*desert-ant-core.git|    path: $sdk|" -e '/^    exactVersion:/d' project.yml > project-lokaal.yml
# Het team dat je eerder in Xcode koos blijft staan als je het project opnieuw maakt.
team=$(sed -n 's/.*DEVELOPMENT_TEAM = "\{0,1\}\([A-Z0-9]\{10\}\)"\{0,1\};.*/\1/p' Hummingbees.xcodeproj/project.pbxproj 2>/dev/null | head -1 || true)
[ -z "$team" ] || sed -i '' "s/^\( *\)CODE_SIGN_STYLE: Automatic/&\\
\1DEVELOPMENT_TEAM: $team/" project-lokaal.yml
.lokaal/xcodegen/bin/xcodegen generate --spec project-lokaal.yml
[ -n "${CI:-}" ] || open Hummingbees.xcodeproj
