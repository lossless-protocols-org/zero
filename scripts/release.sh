#!/usr/bin/env bash
# The only way to make a store build (launch item C-06).
#
#   scripts/release.sh android          the Play bundle (.aab)
#   scripts/release.sh android --apk    the two-ABI Play APK (size check, archive-symbols.sh; not uploaded)
#   scripts/release.sh android --foss   the GitHub APK: the foss flavour, two ABIs, no store code, the free
#                                       app only; same application id and upload key as the sideloaded 2.8
#                                       APK, so it is meant to install over that one (launch decision 4,
#                                       item C-12; the install walk is still to be done)
#   scripts/release.sh ios              the App Store archive (.xcarchive; upload it from Xcode's Organizer)
#   scripts/release.sh check-bundle <source map>
#                                       the last check alone, on any bundle's source map
#
# It refuses unless the working tree is clean (git status --porcelain prints
# nothing), HEAD carries the release tag, and that tag is already on origin at
# this commit (item C-14: zero is GPL-3.0, so the source of the exact build
# must be public when the build is).
#
# The release tag (scripts/release-tag.mjs prints the one this tree needs):
#   v<version>            the first build of a version (the release tags so far:
#                         v2.6.7, v2.7.1, v2.8.0)
#   v<version>-b<build>   a later build of the same version, after
#                         `bun run version:set --build` (v3.0.0-b41)
# Every store build has its own tag and a published tag never moves. No other
# tag is accepted, and the form is not a choice: it follows from whether
# v<version> already sits on an earlier commit.
#
# Then it runs the gates below in
# order, builds, and last reads the built bundle's source map: the entitlement
# check in it must be the original line.
#
# The launch-constant gate (the Play licence key, C-08) runs here and in
# .github/workflows/release.yml only, never in `bun run check` or a test
# build: the value is the owner's to set.
#
# Why: zero has no server and no crash reporter. A store build made from a tree
# that carries a test patch (isPro returning true) gives Pro to every user with
# no error anywhere; the owner would learn it from zero sales. Test variants
# are built from a copy (scripts/build-variant.sh) and never touch
# this tree, and this script is the second lock on the same door.
#
# There is no switch, flag or environment variable that skips a step. If a
# step is wrong, fix the step.
#
# The gate scripts can each be pointed at another tree for their tests
# (ZERO_LICENCE_ROOT, ZERO_LINKS_FILE, ZERO_NO_READ_ROOT,
# ZERO_TOOLCHAIN_ROOT, ZERO_RELEASE_TAG_ROOT; every such variable is named
# ZERO_…, and a jest test keeps it so). One of them left exported in the
# release shell would let a gate pass on a made-up tree, so this script refuses
# to start while any ZERO_ variable is in the environment, set or empty.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd -P)

ORIGINAL_IS_PRO='export const isPro = (state: EntitlementState): boolean => PRO_STATES.includes(state);'

usage() {
  echo "Usage: scripts/release.sh android [--apk | --foss] | ios | check-bundle <source map>" >&2
  exit 2
}
refuse() {
  echo "Refusing: $*" >&2
  exit 1
}
# compgen -e: the names of the exported variables.
overrides=$(compgen -e | grep '^ZERO_' | tr '\n' ' ' || true)
[[ -z "$overrides" ]] || refuse "the environment holds ${overrides% }. ZERO_ variables point the gates at another tree (their tests use them); unset them and run again."
# B-11, B-17: the purchase-sample capture build logs purchases and opens Play's sheet without a
# licence key. android/app/build.gradle reads its switch from gradle's command line only, which
# this script never passes; an environment that names it is refused all the same.
# No pipe: under pipefail, grep -q leaving early could fail env and skip the refusal.
[[ "$(env)" != *zeroCapturePurchaseSample* ]] ||
  refuse "the environment names zeroCapturePurchaseSample (the purchase-sample capture build). A release never carries it; unset it and run again."

failed() {
  echo "FAILED: $*" >&2
  echo "Do not upload this build." >&2
  exit 1
}

# The bundle's source map carries the source of every module (sourcesContent).
# The entitlement check in it must be the original line and nothing else:
# every "export const isPro =" in the map is that line, and there is at least
# one (a map without it proves nothing, so that fails too).
check_bundle() { # <source map>
  local map=$1 original any
  [[ -f "$map" ]] || failed "no source map at $map, so what the bundle was built from cannot be read."
  # grep exits 1 when it finds nothing; that is a count of 0 here, not an error.
  original=$({ grep -o -F "$ORIGINAL_IS_PRO" "$map" || true; } | wc -l | tr -d ' ')
  any=$({ grep -o -F 'export const isPro =' "$map" || true; } | wc -l | tr -d ' ')
  if grep -q -F 'isPro = (_state' "$map"; then
    failed "the built bundle carries the forced-Pro patch (isPro = (_state ...) in $map)."
  fi
  [[ "$original" -ge 1 ]] || failed "the built bundle's source map does not hold the original entitlement check ($map)."
  [[ "$any" == "$original" ]] || failed "the built bundle holds an entitlement check that is not the original line ($map: $any found, $original original)."
  echo "bundle check: the entitlement check in the built bundle is the original ($map)"
}

platform=${1:-}
if [[ "$platform" == check-bundle ]]; then
  [[ $# -eq 2 ]] || usage
  check_bundle "$2"
  exit 0
fi

apk=0
flavour=play
case "$platform" in
  android)
    if [[ $# -eq 2 && "$2" == --apk ]]; then
      apk=1
    elif [[ $# -eq 2 && "$2" == --foss ]]; then
      apk=1
      flavour=foss
    elif [[ $# -ne 1 ]]; then
      usage
    fi
    map="$root/android/app/build/generated/sourcemaps/react/${flavour}Release/index.android.bundle.map"
    outputs="$root/android/app/build/outputs"
    apk_file="$outputs/apk/$flavour/release/app-$flavour-release.apk"
    # One record per Android build (play-bundle, play-apk, foss-apk): archive-symbols.sh keeps all three.
    versions="$outputs/release-tool-versions-$flavour-$([[ "$apk" == 1 ]] && echo apk || echo bundle).txt"
    ;;
  ios)
    [[ $# -eq 1 ]] || usage
    map="$root/ios/build/sourcemaps/main.jsbundle.map"
    versions="$root/ios/build/release/release-tool-versions.txt"
    # Before the gates: the toolchain gate reads this Xcode's version, and the build uses the same one.
    export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}
    ;;
  *) usage ;;
esac

# ---- Refusals: nothing below runs on a tree that is not exactly the tagged commit ----
[[ ! -e "$root/VARIANT_COPY" ]] || refuse "this is a variant build copy (VARIANT_COPY), not the repository."
top=$(git -C "$root" rev-parse --show-toplevel 2>/dev/null || true)
[[ -n "$top" && "$(cd "$top" && pwd -P)" == "$root" ]] || refuse "$root is not the top of a git checkout."

dirty=$(git -C "$root" status --porcelain)
if [[ -n "$dirty" ]]; then
  echo "$dirty" | head -20 >&2 || true
  refuse "the working tree is not clean (git status --porcelain, above). Commit what belongs in the release and tag that commit."
fi

version=$(node -p "require('$root/package.json').version")
# The one tag this tree may be released under: v<version>, or v<version>-b<build> for a later build.
tag=$(cd "$root" && node scripts/release-tag.mjs) || refuse "the release tag for this tree could not be worked out (above)."
[[ -n "$tag" ]] || refuse "scripts/release-tag.mjs named no tag."
head_before=$(git -C "$root" rev-parse HEAD)
head_tags=$(git -C "$root" tag --points-at HEAD)
if ! grep -q -x -F "$tag" <<<"$head_tags"; then
  refuse "HEAD does not carry the tag $tag (package.json says $version; scripts/release-tag.mjs names the tag). Tag the release commit first: git tag $tag"
fi
echo "release $platform: $tag at $head_before, tree clean"

# ---- Gates before the build, in order. Add a gate as a function and name it in PRE_BUILD_GATES. ----

# B-35 checks 1 and 2: the entitlement check is the original line, and nothing in src can force Pro.
gate_source_entitlement() {
  local file="$root/src/pro/entitlement.ts"
  [[ "$(grep -c -F 'export const isPro =' "$file")" == 1 && "$(grep -c -x -F "$ORIGINAL_IS_PRO" "$file")" == 1 ]] ||
    refuse "src/pro/entitlement.ts does not hold the original isPro line (and only it)."
  if grep -rnE 'forcePro|FORCE_PRO' "$root/src" >&2; then
    refuse "src has a switch that forces Pro (above)."
  fi
}

# C-14: the tag is on origin, at this commit, before anything is built for upload.
gate_tag_published() {
  local remote
  # An annotated tag prints two lines (the tag object, then "<commit> refs/tags/<tag>^{}"); the last is the commit.
  remote=$(git -C "$root" ls-remote --tags origin "refs/tags/$tag" "refs/tags/$tag^{}" | awk '{print $1}' | tail -1) ||
    refuse "origin could not be read (git ls-remote), so whether $tag is published is unknown."
  [[ -n "$remote" ]] || refuse "the tag $tag is not on origin. Push it first: git push origin $tag"
  [[ "$remote" == "$head_before" ]] ||
    refuse "the tag $tag on origin is at $remote, not at this commit ($head_before)."
}

# C-04: the tools the repository names, written down for the symbols folder with what was built.
gate_toolchain() {
  # A fresh record each run: a line left by an earlier build (apk gate passed) must not outlive it.
  mkdir -p "$(dirname "$versions")"
  rm -f "$versions"
  (cd "$root" && node scripts/check-toolchain.mjs "$platform" --write "$versions")
  printf 'release %s %s%s\ntag %s\ncommit %s\n' "$platform" "$flavour" "$([[ "$apk" == 1 ]] && echo ' apk' || true)" "$tag" "$head_before" >> "$versions"
}

# C-08 and B-11: a 3.x Play build has a licence key, and the key verifies a pending purchase Play
# signed. The Play flavour only: the GitHub build has no store code and iOS has no key.
gate_licence_key() {
  [[ "$platform" == android && "$flavour" == play ]] || return 0
  (cd "$root" && node scripts/check-licence-key.mjs --release)
}

# H-14: every link the app can open answers, and the Terms hold the purchase section (needs the network).
gate_links() {
  (cd "$root" && node scripts/check-links.mjs)
}

# C-24: the Licences screen's native Android libraries are the ones this build ships (Gradle, offline).
gate_native_notices() {
  [[ "$platform" == android ]] || return 0
  (cd "$root" && node scripts/check-native-notices.mjs)
}

# The whole gate: typecheck, lint, format, jest with coverage, sqlite, no-read, licence key, contrast, type scale.
gate_check() {
  (cd "$root" && bun run check)
}

# The Play bundle cannot be opened and checked the way an APK can, so it is built only after the
# Play APK of this same commit was built and passed its gate (signed, permissions, code). The
# record is the one `release.sh android --apk` writes: the commit, and a last line gate_apk adds.
gate_apk_first() {
  [[ "$platform" == android && "$flavour" == play && "$apk" == 0 ]] || return 0
  local record="$outputs/release-tool-versions-play-apk.txt"
  if [[ ! -f "$record" ]] || ! grep -q -x -F "commit $head_before" "$record" || ! grep -q '^apk gate passed: ' "$record"; then
    refuse "no Play APK of this commit has passed its gate ($record). Build it first: bun run android:release:apk"
  fi
}

PRE_BUILD_GATES=(
  gate_tag_published
  gate_apk_first
  gate_source_entitlement
  gate_toolchain
  gate_licence_key
  gate_links
  gate_native_notices
  gate_check
)
for gate in "${PRE_BUILD_GATES[@]}"; do
  echo "== $gate"
  "$gate"
done

# ---- Build ----
# The map is removed first, so the check after the build reads this build's map or none.
rm -f "$map"
[[ "$platform" != android || "$apk" == 0 ]] || rm -f "$apk_file"
echo "== build"
if [[ "$platform" == android ]]; then
  if [[ "$flavour" == foss ]]; then
    (cd "$root/android" && ./gradlew assembleFossRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)
  elif [[ "$apk" == 1 ]]; then
    (cd "$root/android" && ./gradlew assemblePlayRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)
  else
    (cd "$root/android" && ./gradlew bundlePlayRelease)
  fi
else
  archive="$root/ios/build/release/zero-$version.xcarchive"
  rm -rf "$archive"
  (cd "$root/ios" && xcodebuild -workspace zero.xcworkspace -scheme zero -configuration Release -sdk iphoneos \
    -destination 'generic/platform=iOS' -archivePath "$archive" -allowProvisioningUpdates archive)
  echo "archive: $archive"
fi

# ---- Gates after the build, in order. Add a gate as a function and name it in POST_BUILD_GATES. ----

gate_bundle_entitlement() {
  check_bundle "$map"
}

# The APK itself: signed (an unsigned one means android/keystore.properties was missing), and its
# merged manifest and classes hold only what its flavour may (no INTERNET; foss: no store code at all).
gate_apk() {
  [[ "$platform" == android && "$apk" == 1 ]] || return 0
  [[ -f "$apk_file" ]] || failed "no signed APK at $apk_file (is android/keystore.properties here?)."
  (cd "$root" && node scripts/check-no-read.mjs --flavour "$flavour" --apk "$apk_file") ||
    failed "the APK holds a permission or code its flavour may not ($apk_file)."
  if [[ "$flavour" == foss ]]; then
    # For the GitHub release page, beside the APK.
    (cd "$(dirname "$apk_file")" && shasum -a 256 "$(basename "$apk_file")" > SHA256SUMS)
    echo "GitHub APK: $apk_file (SHA256SUMS beside it)"
  fi
  # Read by gate_apk_first before the Play bundle; kept in the symbols folder with the rest of the record.
  echo "apk gate passed: $(shasum -a 256 "$apk_file" | cut -d' ' -f1)" >> "$versions"
}

# The build must not have changed the tree it was made from.
gate_tree_unchanged() {
  local now
  now=$(git -C "$root" status --porcelain)
  if [[ -n "$now" || "$(git -C "$root" rev-parse HEAD)" != "$head_before" ]]; then
    echo "$now" | head -20 >&2 || true
    failed "the build changed the working tree or HEAD moved while it ran."
  fi
}

POST_BUILD_GATES=(
  gate_bundle_entitlement
  gate_apk
  gate_tree_unchanged
)
for gate in "${POST_BUILD_GATES[@]}"; do
  echo "== $gate"
  "$gate"
done
echo "release $platform $flavour: built from $tag ($head_before). Next: scripts/archive-symbols.sh (docs/RELEASE_QA.md)."
