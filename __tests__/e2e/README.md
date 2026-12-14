# End-to-end flows (Maestro)

These flows drive the real release app on a device or emulator through its UI. They are the one kind of test that catches what jest cannot: native screens, the keyboard, the share sheet, and the bundled JS.

- `first-run.yaml`: onboarding, then the first expense, then a backup export. **It clears the app's data.**
- `android/`: flows for the Android QA build.
- `ios/`: flows for an iOS simulator build made by `scripts/build-variant.sh --platform ios-sim` (`common/` holds their shared steps; run `ios/push-fixtures.sh <udid>` first for the ones that restore a backup).

## The app id is always given, and is never the store app

Most flows start by clearing the app's data. So no flow names an app: each takes its id from the command line and begins with a guard that fails, before anything is launched or cleared, unless the id is one of the disposable test ids listed in `test-app-ids.json`: `com.anotherwhy.zero.e2e`, `.e2efree`, `.upgrade`, `.pro`, `.free`, `.prodata`, `.freedata`. Any other id is refused, the store app and the builds a person may keep real data in (`.qa`, `.v2`, `.v3`, `.demo`) included. A flow may clear whatever app it is pointed at, so only an app made to be cleared is accepted.

```sh
maestro test __tests__/e2e/first-run.yaml -e APP_ID=com.anotherwhy.zero.e2e
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
  maestro --device <udid> test __tests__/e2e/ios/05-recurring.yaml -e APP_ID=com.anotherwhy.zero.e2e
```

Without `-e APP_ID=…`, or with an id that is not on the list, the first step fails and nothing else runs. Do not add a default id to a flow, and do not write an id into a `common/` file: Maestro launches a subflow under the subflow's own `appId`, so a subflow that names the store app clears the store app. The list is written out in each flow's guard (Maestro cannot read a file there); `__tests__/scripts/e2eAppId.test.ts` fails if a flow's guard differs from `test-app-ids.json` or a flow breaks these rules. To add a test id, add it to the JSON file and to every guard.

## Running

1. Install the Maestro CLI (https://maestro.mobile.dev). It is a tool on your machine, not a project dependency.
2. Build a test variant under a test id and install it: `scripts/build-variant.sh .e2e "zero E2E" 0 out.apk`, then `adb install -r out.apk`. The plain QA build (`assemblePlayQa`, `com.anotherwhy.zero.qa`) is not accepted by the flows.
3. Run `bun run test:e2e` (it passes `com.anotherwhy.zero.e2e`), or one flow as above.

CI has a weekly and on-demand workflow (`.github/workflows/e2e.yml`) for the first-run flow on an Android emulator against the QA build. It has not passed yet (launch item C-03): check its last run before relying on it.

Selectors are the English copy and accessibility labels from `src/i18n/locales/en.json`. When copy changes, update the flow in the same change.
