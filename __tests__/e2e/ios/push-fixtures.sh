#!/bin/sh
# Put the QA backup fixtures where the iOS file picker can see them
# ("On My iPhone" in the Files app = the FileProvider LocalStorage group).
# The small fixture is rebuilt for today so its rows sit in this month.
#   sh __tests__/e2e/ios/push-fixtures.sh <simulator-udid>
set -eu
UDID=${1:?simulator udid}
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}
ROOT=$(cd "$(dirname "$0")/../../.." && pwd)
GROUP=$(xcrun simctl get_app_container "$UDID" com.apple.DocumentsApp groups | awk '/FileProvider.LocalStorage/ {print $2}')
DEST="$GROUP/File Provider Storage"
mkdir -p "$DEST"
TMP=$(mktemp -d)
(cd "$ROOT/references/qa/e2e" && python3 -I -c "
import sys; sys.path.insert(0, '.')
import datetime as dt
from fixtures import small_fixture as s
import json
t = dt.date.today()
s.write(t, '$TMP/qa-small.json')
# qa-missed.json: the small fixture plus one monthly rule that started 4 months back on the 15th
# and was never run, so the app finds it missed (M13). Hand count: every 15th from then up to today.
d = s.build(t)
start = dt.date(t.year + (t.month - 5) // 12, (t.month - 5) % 12 + 1, 15)
d['data']['recurring'].append({'ref': 's5', 'target': 'expense', 'title': 'QA Paper', 'account': 'Wallet',
    'amount': 100, 'cadence': 'monthly', 'interval': 1, 'startDate': start.isoformat(), 'endDate': None,
    'nextIndex': 0, 'remindDaysBefore': None, 'active': True, 'category': {'name': 'Other'}})
json.dump(d, open('$TMP/qa-missed.json', 'w'), indent=1, ensure_ascii=False)")
# Names sort a, b, c so the picker grid (by name) holds them in a known order:
# first icon = small (restore-small.yaml), second = missed, third = year.
rm -f "$DEST/qa-small.json" "$DEST/qa-missed.json" "$DEST/qa-year.json"
cp "$TMP/qa-small.json" "$DEST/qa-a-small.json"
cp "$TMP/qa-missed.json" "$DEST/qa-b-missed.json"
cp "$ROOT/references/qa/e2e/fixtures/year.json" "$DEST/qa-c-year.json"
rm -rf "$TMP"
ls "$DEST"
