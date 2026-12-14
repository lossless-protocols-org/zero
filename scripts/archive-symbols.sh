#!/usr/bin/env bash
# Collects one release's artefacts and symbols into
# references/play-vitals/symbols/v<version>-vc<code>/ (M25, v2.7.1), so a
# Play or App Store stack can be symbolicated later. Release-gate step 5.
#
#   SYMBOLS_COPY_DIR=<folder on another drive> scripts/archive-symbols.sh <version> <versionCode> [path/to/zero.xcarchive]
#
# Android pieces are required (AAB, APK, Hermes map, R8 mapping.txt from 2.8); the APK's versionCode
# must match when aapt is available. From 3.0 the GitHub build (the foss flavour, launch decision 4)
# is required too: its APK, Hermes map and mapping.txt go in foss/. With an Xcode archive, the iOS
# Hermes map (written by the bundle phase to ios/build/sourcemaps/) and every dSYM in the archive
# are required (the app's and the widget extension's: a widget crash cannot be read back without
# its own), and the map must not be older than the archive. The tool versions, tag and commit
# scripts/release.sh wrote for each build (Play bundle, Play APK, GitHub APK, iOS) are kept beside
# them, one file per build (launch item C-04).
#
# zero has no crash reporter: a stack a user pastes is the only signal, and these files are the
# only way to read it. So they are kept twice (launch item C-15): SYMBOLS_COPY_DIR names the
# second place, on another drive than the first, and the copy there is verified against
# SHA256SUMS; when both places are on one volume it says so. Everything is staged in a temp folder and moved into place only when complete, so a
# failure never leaves a half-written folder that blocks the next run.
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: SYMBOLS_COPY_DIR=<folder on another drive> scripts/archive-symbols.sh <version> <versionCode> [path/to/zero.xcarchive]" >&2
  exit 1
fi
version=$1
code=$2
archive=${3:-}

root=$(cd "$(dirname "$0")/.." && pwd)
dest="${SYMBOLS_DIR:-$root/references/play-vitals/symbols}/v${version}-vc${code}"
outputs="$root/android/app/build/outputs"

fail() {
  echo "Refusing: $*" >&2
  exit 1
}

[[ -e "$dest" ]] && fail "$dest already exists."
copy_root=${SYMBOLS_COPY_DIR:-}
[[ -n "$copy_root" ]] || fail "SYMBOLS_COPY_DIR is not set. Name a folder on another drive for the second copy of the symbols."
[[ -d "$copy_root" ]] || fail "SYMBOLS_COPY_DIR is not a folder: $copy_root"
copy="$(cd "$copy_root" && pwd -P)/v${version}-vc${code}"
[[ "$copy" != "$dest" && "$copy" != "$(cd "$(dirname "$dest")" 2>/dev/null && pwd -P)/v${version}-vc${code}" ]] ||
  fail "SYMBOLS_COPY_DIR is the first copy's own folder; the second copy belongs on another drive."
[[ -e "$copy" ]] && fail "$copy already exists."
# Two folders on one volume are lost together. The device id tells (GNU stat first, then BSD);
# a warning, not a refusal: it cannot tell two partitions of one disk from two disks either.
device() { stat -c %d "$1" 2>/dev/null || stat -f %d "$1"; }
first_root=$(dirname "$dest")
while [[ ! -d "$first_root" ]]; do first_root=$(dirname "$first_root"); done
if [[ "$(device "$first_root")" == "$(device "$copy_root")" ]]; then
  echo "WARNING: both copies are on the same volume ($first_root and $copy_root). Put SYMBOLS_COPY_DIR on another drive." >&2
fi
[[ -z "$archive" || -d "$archive" ]] || fail "not an Xcode archive folder: $archive"

aab="$outputs/bundle/playRelease/app-play-release.aab"
apk="$outputs/apk/play/release/app-play-release.apk"
map="$root/android/app/build/generated/sourcemaps/react/playRelease/index.android.bundle.map"
# R8 is on from 2.8: without this file no Java/Kotlin frame can be read back.
r8map="$outputs/mapping/playRelease/mapping.txt"
# scripts/release.sh writes one record of the tools, the tag and the commit per Android build.
version_modes=(play-bundle play-apk foss-apk)
version_files=()
for mode in "${version_modes[@]}"; do version_files+=("$outputs/release-tool-versions-$mode.txt"); done
for file in "$aab" "$apk" "$map" "$r8map" "${version_files[@]}"; do
  [[ -f "$file" ]] || fail "missing $file — build it first (bun run android:release, android:release:apk, android:release:foss)."
done
# The GitHub build: the foss flavour, its own Hermes map and R8 mapping.
foss_apk="$outputs/apk/foss/release/app-foss-release.apk"
foss_map="$root/android/app/build/generated/sourcemaps/react/fossRelease/index.android.bundle.map"
foss_r8map="$outputs/mapping/fossRelease/mapping.txt"
for file in "$foss_apk" "$foss_map" "$foss_r8map"; do
  [[ -f "$file" ]] || fail "missing $file — build the GitHub APK first (bun run android:release:foss)."
done

# The APK must be the build being archived, not a leftover.
aapt=$(ls "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/nonexistent}}"/build-tools/*/aapt 2>/dev/null | tail -1 || true)
if [[ -n "$aapt" ]]; then
  for built in "$apk" "$foss_apk"; do
    apk_code=$("$aapt" dump badging "$built" | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p")
    [[ "$apk_code" == "$code" ]] || fail "$built is versionCode $apk_code, not $code."
  done
else
  echo "Note: aapt not found (set ANDROID_HOME); the APK's versionCode was not checked." >&2
fi

# A file's modification time in seconds: GNU stat first (BSD stat refuses -c and prints nothing), then BSD.
mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }

ios_map="$root/ios/build/sourcemaps/main.jsbundle.map"
if [[ -n "$archive" ]]; then
  [[ -f "$ios_map" ]] || fail "missing $ios_map — archive from Xcode (the bundle phase writes it)."
  # The bundle phase writes the map minutes before the archive's Info.plist;
  # a map more than an hour older belongs to an earlier build.
  map_age=$(( $(mtime "$archive/Info.plist") - $(mtime "$ios_map") ))
  (( map_age < 3600 )) || fail "$ios_map is older than the archive; it belongs to an earlier build."
  [[ -d "$archive/dSYMs/zero.app.dSYM" ]] || fail "missing $archive/dSYMs/zero.app.dSYM."
  # The widget extension's own dSYM (ZeroWidget…appex.dSYM): without it a widget crash is unreadable.
  compgen -G "$archive/dSYMs/*.appex.dSYM" > /dev/null || fail "no widget extension dSYM (*.appex.dSYM) in $archive/dSYMs."
  ios_versions="$root/ios/build/release/release-tool-versions.txt"
  [[ -f "$ios_versions" ]] || fail "missing $ios_versions — archive with scripts/release.sh ios (it writes the file)."
fi

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp "$aab" "$stage/app-release-vc${code}.aab"
cp "$apk" "$stage/app-release-vc${code}.apk"
cp "$map" "$stage/index.android.bundle.map"
cp "$r8map" "$stage/mapping.txt"
for mode in "${version_modes[@]}"; do
  cp "$outputs/release-tool-versions-$mode.txt" "$stage/tool-versions-android-$mode.txt"
done
mkdir -p "$stage/foss"
cp "$foss_apk" "$stage/foss/app-foss-release-vc${code}.apk"
cp "$foss_map" "$stage/foss/index.android.bundle.map"
cp "$foss_r8map" "$stage/foss/mapping.txt"
if [[ -n "$archive" ]]; then
  mkdir -p "$stage/ios"
  cp "$ios_map" "$stage/ios/main.jsbundle.map"
  cp "$ios_versions" "$stage/ios/tool-versions-ios.txt"
  # Every dSYM in the archive: the app, the widget extension, and any framework that has one.
  cp -R "$archive"/dSYMs/*.dSYM "$stage/ios/"
else
  echo "Note: no Xcode archive given; iOS map and dSYM not collected." >&2
fi
(cd "$stage" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 shasum -a 256 > SHA256SUMS)

# The second copy first, read back and checked: a copy that was not verified is a hope, not a copy.
# It is made before the first copy is put in place, so a failure here leaves nothing behind and
# the run can simply be repeated.
if ! cp -R "$stage" "$copy" || ! (cd "$copy" && shasum -a 256 -c --quiet SHA256SUMS); then
  rm -rf "$copy"
  fail "the second copy at $copy could not be written or does not match SHA256SUMS; nothing was archived."
fi

mkdir -p "$(dirname "$dest")"
mv "$stage" "$dest"
trap - EXIT
echo "Archived to $dest:"
(cd "$dest" && find . -type f | sort)
echo "Second copy verified at $copy"
