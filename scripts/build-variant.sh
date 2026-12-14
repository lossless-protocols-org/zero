#!/usr/bin/env bash
# Builds a test copy of zero beside the user's own apps, WITHOUT touching the
# working tree (launch item C-06).
#
#   scripts/build-variant.sh [options] <idSuffix> <launcher label> <pro 1|0> <out>
#
#   e.g.  build-variant.sh .e2e "zero E2E" 1 /path/zero-e2e.apk
#         build-variant.sh --platform ios-sim .e2e "zero E2E" 1 /path/zero-e2e.app
#
# Options (before the four arguments):
#   --platform android|ios-sim|ios-device   default android.
#       android     the QA build (R8, bundled JS, debug key); <out> is an .apk
#       ios-sim     Release for the simulator; <out> is a .app folder
#       ios-device  Release for a phone (signing as the project is set); <out> is a .app folder
#   --files-sharing   iOS only: the app's Documents show in Files (UIFileSharingEnabled),
#                     so a backup copied there can be picked ("data" variants).
#   --dry-run         make the build copy and patch it, then stop before the native build.
#
# How it stays safe. The working tree is only ever READ. Everything is mirrored
# into a build copy outside the tree (rsync; node_modules and ios/Pods as APFS
# clones, which cost no space on the same volume), and the variant's patches
# (application id suffix, launcher label, the QA shortcuts' target package, and
# for pro=1 the forced entitlement) are written to the copy alone. Kill the
# script at any point and the working tree is as it was: there is nothing to
# restore. The copy is kept between runs so Gradle and Xcode build
# incrementally; every run re-mirrors it first, which also undoes the last
# run's patches. The copy has no .git and carries the file VARIANT_COPY, and
# scripts/release.sh refuses to build from such a folder.
#
#   ZERO_VARIANT_DIR   where the copy lives. Default: beside the tree,
#                      <parent>/.zero-variant-build-<tree folder name>.
#
# One build at a time per copy: run it under whatever lock your other native
# builds hold (for example /usr/bin/lockf -k <lock file> scripts/build-variant.sh ...).
set -euo pipefail

PLATFORM=android
FILES_SHARING=0
DRY_RUN=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --platform) PLATFORM=${2:?--platform needs a value}; shift 2 ;;
    --files-sharing) FILES_SHARING=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --) shift; break ;;
    --*) echo "Refusing: unknown option $1" >&2; exit 2 ;;
    *) break ;;
  esac
done
if [[ $# -ne 4 ]]; then
  echo "Usage: build-variant.sh [--platform android|ios-sim|ios-device] [--files-sharing] [--dry-run] <idSuffix> <label> <pro 1|0> <out>" >&2
  exit 2
fi
SUFFIX=$1; LABEL=$2; PRO=$3; OUT=$4

fail() { echo "Refusing: $*" >&2; exit 2; }
case "$PLATFORM" in android|ios-sim|ios-device) ;; *) fail "unknown platform '$PLATFORM'." ;; esac
[[ "$SUFFIX" =~ ^\.[a-z0-9]+$ ]] || fail "the id suffix must look like .e2e (got '$SUFFIX'); a variant never takes the store app's own id."
[[ "$PRO" == 0 || "$PRO" == 1 ]] || fail "pro must be 1 or 0 (got '$PRO')."
[[ "$FILES_SHARING" == 0 || "$PLATFORM" != android ]] || fail "--files-sharing is for the iOS builds."

ZERO=$(cd "$(dirname "$0")/.." && pwd -P)
COPY=${ZERO_VARIANT_DIR:-$(dirname "$ZERO")/.zero-variant-build-$(basename "$ZERO")}
COPY=$(python3 -I -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$COPY")
# The copy is never the tree, never inside it, never around it.
case "$COPY/" in "$ZERO/"*) fail "the build copy ($COPY) is inside the working tree ($ZERO)." ;; esac
case "$ZERO/" in "$COPY/"*) fail "the working tree ($ZERO) is inside the build copy ($COPY)." ;; esac
case "$OUT" in /*) ;; *) OUT="$PWD/$OUT" ;; esac
mkdir -p "$COPY"

# ---- 1. mirror the tree into the copy (reads the tree, writes the copy) ----
# Build outputs and dependency folders in the copy are left alone (excluded,
# so --delete does not remove them); everything else is made equal to the
# tree. A file the last run patched differs in size or time, so it is put back.
rsync -a --delete \
  --exclude '/.git' --exclude '/VARIANT_COPY' --exclude '/.variant-stamps' \
  --exclude '/node_modules' --exclude '/ios/Pods' \
  --exclude '/android/.gradle' --exclude '/android/build' --exclude '/android/app/build' --exclude '/android/app/.cxx' \
  --exclude '/ios/build' --exclude '/ios/DerivedData' \
  --exclude '/references' --exclude '/handbook' --exclude '/graphify-out' --exclude '/coverage' \
  "$ZERO/" "$COPY/"
printf 'A build copy made by scripts/build-variant.sh from %s.\nIt may carry a forced entitlement. Never release from here.\n' "$ZERO" > "$COPY/VARIANT_COPY"
mkdir -p "$COPY/.variant-stamps"

# Dependency folders: cloned (on macOS cp -c: an APFS clone, or a plain copy on
# another volume; elsewhere a plain copy) when missing or when the lockfile
# changed since the last clone.
# A folder's modification time: GNU stat first (BSD stat refuses -c and prints nothing), then BSD.
mtime() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }
clone_dep() { # <folder relative to the tree> <lockfile relative to the tree>
  local dir=$1 lock=$2 stamp sum
  [[ -d "$ZERO/$dir" ]] || return 0
  stamp="$COPY/.variant-stamps/$(echo "$dir" | tr '/' '_')"
  sum=$( { [[ -f "$ZERO/$lock" ]] && shasum -a 256 < "$ZERO/$lock"; mtime "$ZERO/$dir"; } | shasum -a 256 | cut -d' ' -f1)
  if [[ -d "$COPY/$dir" && -f "$stamp" && "$(cat "$stamp")" == "$sum" ]]; then return 0; fi
  echo "cloning $dir into the build copy"
  rm -rf "$COPY/$dir" "$stamp"
  mkdir -p "$(dirname "$COPY/$dir")"
  if [[ "$(uname)" == Darwin ]]; then cp -c -R "$ZERO/$dir" "$COPY/$dir"; else cp -R "$ZERO/$dir" "$COPY/$dir"; fi
  echo "$sum" > "$stamp"
}
clone_dep node_modules bun.lock
if [[ "$PLATFORM" != android ]]; then
  clone_dep ios/Pods ios/Podfile.lock
  # pod install writes the codegen sources here, and the Pods project compiles them from here.
  clone_dep ios/build/generated ios/Podfile.lock
fi

# ---- 2. patch the copy, and only the copy ----
ZERO="$ZERO" COPY="$COPY" SUFFIX="$SUFFIX" LABEL="$LABEL" PRO="$PRO" PLATFORM="$PLATFORM" FILES_SHARING="$FILES_SHARING" python3 -I - <<'PY'
import os, plistlib, re

tree, copy = os.path.realpath(os.environ['ZERO']), os.path.realpath(os.environ['COPY'])
suffix, label = os.environ['SUFFIX'], os.environ['LABEL']


def target(relative):
    """A path in the copy. Refuses anything that resolves into the working tree."""
    path = os.path.realpath(os.path.join(copy, relative))
    assert path.startswith(copy + os.sep), path
    assert not path.startswith(tree + os.sep), 'refusing to write in the working tree: ' + path
    return path


def swap(relative, old, new):
    path = target(relative)
    text = open(path).read()
    assert text.count(old) == 1, '%s: expected exactly one %r' % (relative, old)
    open(path, 'w').write(text.replace(old, new))


if os.environ['PRO'] == '1':
    swap('src/pro/entitlement.ts',
         'export const isPro = (state: EntitlementState): boolean => PRO_STATES.includes(state);',
         'export const isPro = (_state: EntitlementState): boolean => true;')

if os.environ['PLATFORM'] == 'android':
    gradle = open(target('android/app/build.gradle')).read()
    app_id = re.search(r'applicationId "([^"]+)"', gradle).group(1)
    swap('android/app/build.gradle', 'def qaIdSuffix = ".qa"', 'def qaIdSuffix = "%s"' % suffix)
    swap('android/app/src/qa/res/values/strings.xml', '>zero QA<', '>%s<' % label)
    # The QA copy of the static launcher shortcuts names its package literally
    # (manual-2026-12 F30), so it is pointed at the variant's id too.
    path = target('android/app/src/qa/res/xml/shortcuts.xml')
    text = open(path).read()
    qa_target = 'android:targetPackage="%s.qa"' % app_id
    assert qa_target in text
    open(path, 'w').write(text.replace(qa_target, 'android:targetPackage="%s%s"' % (app_id, suffix)))
elif os.environ['FILES_SHARING'] == '1':
    path = target('ios/zero/Info.plist')
    with open(path, 'rb') as f:
        plist = plistlib.load(f)
    plist['UIFileSharingEnabled'] = True
    plist['LSSupportsOpeningDocumentsInPlace'] = True
    with open(path, 'wb') as f:
        plistlib.dump(plist, f)
PY
echo "build copy ready: $COPY (pro=$PRO, id suffix $SUFFIX, $PLATFORM)"
if [[ "$DRY_RUN" == 1 ]]; then echo "dry run: stopped before the native build"; exit 0; fi

# ---- 3. build in the copy ----
ORIGINAL_LINE='export const isPro = (state: EntitlementState): boolean => PRO_STATES.includes(state);'
# What Metro really bundled, read from the source map: the forced form for
# pro=1, the original for pro=0. Proves the bundle came from the copy.
check_map() {
  local map=$1 forced original
  [[ -f "$map" ]] || { echo "FAILED: no source map at $map, so what the bundle was built from cannot be read" >&2; return 1; }
  forced=$(grep -c -F 'isPro = (_state' "$map" || true)
  original=$(grep -c -F "$ORIGINAL_LINE" "$map" || true)
  if [[ "$PRO" == 1 && "$forced" -ge 1 && "$original" == 0 ]]; then echo "bundle check: Pro is forced in this bundle (as asked)"
  elif [[ "$PRO" == 0 && "$forced" == 0 && "$original" -ge 1 ]]; then echo "bundle check: the entitlement is the original in this bundle (as asked)"
  else echo "FAILED: pro=$PRO but the bundle's source map has forced=$forced original=$original ($map)" >&2; return 1; fi
}

if [[ "$PLATFORM" == android ]]; then
  cd "$COPY/android"
  rm -f "$COPY"/android/app/build/outputs/apk/play/qa/*.apk
  ./gradlew assemblePlayQa -q --console=plain 2>&1 | tail -20
  APK=$(ls -t "$COPY"/android/app/build/outputs/apk/play/qa/*.apk | head -1)
  check_map "$COPY/android/app/build/generated/sourcemaps/react/playQa/index.android.bundle.map"
  mkdir -p "$(dirname "$OUT")"
  cp "$APK" "$OUT"
else
  export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}
  APP_ID=$(sed -n 's/.*applicationId "\([^"]*\)".*/\1/p' "$COPY/android/app/build.gradle" | head -1)
  if [[ "$PLATFORM" == ios-sim ]]; then
    SDK=iphonesimulator; DEST='generic/platform=iOS Simulator'; SIGN=()
  else
    SDK=iphoneos; DEST='generic/platform=iOS'; SIGN=(-allowProvisioningUpdates)
  fi
  DD="$COPY/ios/build/variant-dd"
  rm -f "$COPY/ios/build/sourcemaps/main.jsbundle.map"
  cd "$COPY/ios"
  xcodebuild -workspace zero.xcworkspace -scheme zero -configuration Release -sdk "$SDK" \
    -destination "$DEST" -derivedDataPath "$DD" ${SIGN[@]+"${SIGN[@]}"} \
    ZERO_BUNDLE_ID="$APP_ID$SUFFIX" ZERO_DISPLAY_NAME="$LABEL" build 2>&1 | grep -E "error:|warning: .*VARIANT|BUILD (SUCCEEDED|FAILED)" | tail -20
  APP="$DD/Build/Products/Release-$SDK/zero.app"
  [[ -d "$APP" ]] || { echo "FAILED: no app at $APP" >&2; exit 1; }
  check_map "$COPY/ios/build/sourcemaps/main.jsbundle.map"
  mkdir -p "$(dirname "$OUT")"
  rm -rf "$OUT"
  cp -R "$APP" "$OUT"
  /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' -c 'Print :CFBundleDisplayName' "$OUT/Info.plist"
fi
ls -ld "$OUT"
