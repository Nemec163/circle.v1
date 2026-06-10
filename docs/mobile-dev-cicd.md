# Mobile Dev iPhone CI/CD

This document defines the recommended iPhone manual-QA lane for Circle while the backend dev contour runs on the single VPS environment.

The goal is simple:

- push a commit
- let the backend deploy to the dev VPS
- deliver the correct mobile artifact to the iPhone
- open the iPhone app and manually verify the change

The CI/CD shape follows current Expo/EAS guidance:

- EAS environment variables are the source of truth for cloud builds and updates, while `apps/mobile/eas.json` pins non-secret bootstrap values that must exist before `app.config.js` can resolve the correct variant.
- `eas update` runs with `--environment preview`, so OTA updates use the same `preview` variables as the `qa` build.
- `runtimeVersion.policy = fingerprint` stays enabled, so native/runtime-affecting changes require a new binary instead of a risky OTA update.
- GitHub Actions stores tokens, App Store Connect credentials, and the minimal non-secret QA bootstrap config needed to evaluate `app.config.js`; the complete runtime environment lives in EAS environments.
- GitHub Actions workflows opt into the Node 24 JavaScript action runtime with `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24=true`, keeping the QA lane ahead of the 2026 runner cutoff for Node 20-hosted actions.
- iPhone QA uses the TestFlight-installed `qa` app. Local Xcode/device/simulator work is only the `development` lane.

## Hard Prerequisite

The `qa` lane requires a paid Apple Developer Program membership.

Without it:

- you can still test directly on your own iPhone from Xcode
- you cannot use TestFlight as the commit-driven QA lane
- you should treat the Xcode-installed app as the only active iPhone lane for now

## Recommended Lanes

- `development`
  - purpose: local engineering and Metro-based debugging
  - build type: Expo development client
  - EAS environment: `development`
  - app variant: `development`
  - iOS bundle id: `com.nmc.circle.dev`
  - URL scheme: `circle-dev://`
- `qa`
  - purpose: the stable iPhone manual-QA lane
  - build type: store/TestFlight build
  - EAS environment: `preview`
  - update channel: `qa`
  - app variant: `qa`
  - iOS bundle id: `com.nmc.circle.qa`
  - URL scheme: `circle://`
- `production`
  - purpose: public release
  - build type: store/App Store build
  - EAS environment: `production`
  - update channel: `production`
  - app variant: `production`
  - iOS bundle id: `com.nmc.circle`
  - URL scheme: `circle://`

`qa` is the lane you keep installed on the iPhone for commit-driven manual testing.

## Agent-Safe Release Contract

This section is the release contract for both humans and AI agents. If it conflicts with an improvised command, this section wins.

Canonical release path:

1. Make the code change on `dev`.
2. Commit and push to `dev`.
3. Monitor `.github/workflows/dev-vps-deploy.yml` until it reaches `success`.
4. For JS-safe mobile changes, verify the `mobile-ota-update` job published to channel `qa`.
5. For native-affecting mobile changes, verify the `mobile-ios-qa-build` job completed EAS Build, EAS Submit, and App Store Connect/TestFlight processing.
6. Open the already-installed `circle QA` app from TestFlight and test against `https://api.circle.nemec.app`.

Manual dispatches allowed for this lane:

```sh
gh workflow run dev-vps-deploy.yml \
  --repo Nemec163/circle.v1 \
  --ref dev \
  -f force_mobile_ios_build=true
```

Use that only when a fresh QA TestFlight binary is needed even though the diff classifier does not see native-affecting files.

```sh
gh workflow run dev-vps-deploy.yml \
  --repo Nemec163/circle.v1 \
  --ref dev \
  -f testflight_ios_build_number=<build-number> \
  -f assign_testflight_groups=false
```

Use that only to inspect an existing App Store Connect/TestFlight build without deploying backend code or creating another IPA. Set `assign_testflight_groups=true` only when the user explicitly wants configured external TestFlight groups updated.

Forbidden release paths:

- iOS simulator is not a TestFlight release path.
- Expo Go is not a TestFlight release path.
- Metro/dev-client/Xcode install is not a TestFlight release path.
- Local ad hoc `eas build` / `eas submit` is not the shared QA release path when GitHub Actions can run.
- `development` and `production` EAS profiles must not be used to satisfy a QA TestFlight request.
- Do not use `--no-wait`; green release evidence requires terminal build, submit, and Apple processing states.
- Do not use `--what-to-test`; EAS maps it to a submission changelog and can block non-Enterprise accounts.
- Do not create new bundle IDs, App Store Connect apps, certificates, profiles, or simulator runtimes to release an existing QA app update.

Completion evidence:

- GitHub Actions run URL and `success` conclusion.
- EAS iOS build id, build number, and `FINISHED` status.
- EAS submission id and `FINISHED` status.
- App Store Connect build id with `processingState=VALID`.
- TestFlight beta detail with `internalBuildState=IN_BETA_TESTING`.
- QA internal group visible with `hasAccessToAllBuilds=true`, or configured external groups assigned through the explicit group-assignment path.

If a release fails, fix the canonical workflow, credentials, or config and rerun the canonical workflow. Do not switch to simulator/dev-client/local install as a substitute for TestFlight delivery.

## If You Currently Install From Xcode

That build is still valid. It becomes the `development` lane, not the `qa` lane.

Practical meaning:

- the Xcode-installed app is for local debugging, Metro, breakpoints, and native iteration
- the TestFlight-installed `qa` app is for "push commit -> wait for CI/CD -> open app on iPhone -> test against the VPS dev server"

After this setup, the intended end state on one iPhone is two Circle apps:

- `circle Dev`
  - installed from Xcode or local development tooling
  - uses `circle-dev://`
  - for local engineering work
- `circle QA`
  - installed from TestFlight
  - uses `circle://`
  - for remote VPS-backed post-commit QA

The point is not to replace the Xcode build. The point is to stop using the Xcode build as the primary commit-driven QA surface.

If you do not yet have the paid Apple account, stop at this stage:

1. keep using the Xcode-installed `circle Dev` app
2. point that app at the VPS dev API when you want remote-backend testing
3. leave the `qa` TestFlight lane disabled until the Apple account exists

For local physical-iPhone development, install a development client for `com.nmc.circle.dev`, then run:

```sh
pnpm dev:mobile:device
```

That command starts Expo in dev-client LAN mode. It is not the TestFlight delivery lane, and it expects the phone and workstation to be on the same network unless `DEV_PUBLIC_API_BASE_URL` / `DEV_MOBILE_API_BASE_URL` point elsewhere.

## Delivery Rules

Every push to `dev` follows this order:

1. run workspace validation
2. run an iOS bundle smoke export for the mobile app
3. deploy the backend to the dev VPS
4. classify the mobile change set
5. if the change is JS-safe, publish an OTA update to channel `qa`
6. if the change is native-affecting, trigger a fresh iOS `qa` build and auto-submit it to TestFlight

Backend-only commits do not need mobile delivery. The already-installed `qa` app points to the VPS dev API and can test the new backend immediately after deploy.

The iOS bundle smoke is intentionally before deploy. If Metro cannot build the iOS startup bundle, CI stops before shipping a backend release paired with a broken mobile app.

## JS-Safe Vs Native-Affecting

JS-safe changes:

- `apps/mobile/app/**`
- `apps/mobile/src/**`
- `apps/mobile/assets/**`
- `packages/api-client/**`
- `packages/contracts/**`
- `packages/design-tokens/**`

Native-affecting changes:

- `apps/mobile/app.config.js`
- `apps/mobile/eas.json`
- `apps/mobile/package.json`
- `apps/mobile/ios/**`
- `apps/mobile/android/**`
- `scripts/ci/create-eas-ios-local-credentials.mjs`
- repo-level dependency graph or package patches that can affect the Expo native build:
  - `package.json`
  - `pnpm-lock.yaml`
  - `patches/**`

Rules:

- OTA is allowed only for JS-safe changes.
- If a commit touches the native-affecting surface, skip OTA and let CI wait for the new TestFlight build.
- OTA publication happens only after the VPS deploy succeeds.
- Native builds produce a fresh `qa` TestFlight binary for the already-installed iPhone app.
- The current CI path generates ephemeral App Store signing files from the App Store Connect API key, injects `credentialsSource=local` only inside the runner, waits for the EAS build, waits for EAS Submit, and then waits for the App Store Connect build to become TestFlight-valid.
- The CI build trigger intentionally does not pass `--what-to-test`; EAS maps that value to a submission changelog, which is plan-gated and can block TestFlight delivery.
- If Apple reports the current iOS Distribution certificate limit, the QA signing job may rotate a small configured number of oldest current iOS Distribution certificates when `IOS_ALLOW_DISTRIBUTION_CERT_ROTATION=true`. The workflow currently caps that at `2` for QA. Do not use this recovery path for production signing; long-lived production signing should use stored encrypted credentials or EAS-managed credentials.
- CI must fail clearly when App Store Connect secrets are missing, certificate rotation still cannot free a signing slot, EAS build or submit fails, or App Store Connect never marks the build valid for TestFlight.

## Required EAS Environment Variables

Set these in Expo/EAS, not in GitHub Actions:

### `development` environment

- `APP_VARIANT=development`
- `EXPO_PUBLIC_EAS_PROJECT_ID=<expo-project-id>`
- `EXPO_PUBLIC_SENTRY_DSN=<optional mobile sentry dsn>`
- `EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS=false`

`EXPO_PUBLIC_API_BASE_URL` is usually local/LAN-only for development and can stay outside this pipeline.

### `preview` environment

- `APP_VARIANT=qa`
- `EXPO_PUBLIC_API_BASE_URL=https://<your-dev-api-host>`
- `EXPO_PUBLIC_EAS_PROJECT_ID=<expo-project-id>`
- `EXPO_PUBLIC_SENTRY_DSN=<optional mobile sentry dsn>`
- `EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS=false`

This is the environment used by the `qa` build and OTA jobs.
If `APP_VARIANT`, `EXPO_PUBLIC_API_BASE_URL`, or `EXPO_PUBLIC_EAS_PROJECT_ID` is missing, CI should fail rather than shipping a dev-shaped QA build.

### `production` environment

- `APP_VARIANT=production`
- `EXPO_PUBLIC_API_BASE_URL=https://<your-production-api-host>`
- `EXPO_PUBLIC_EAS_PROJECT_ID=<expo-project-id>`
- `EXPO_PUBLIC_SENTRY_DSN=<optional mobile sentry dsn>`
- `EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS=false`

## Required GitHub Secrets

- `EXPO_TOKEN`
- `EXPO_ASC_APP_ID`
- `EXPO_ASC_KEY_ID`
- `EXPO_ASC_ISSUER_ID`
- `EXPO_ASC_API_KEY_P8`
- `EXPO_TESTFLIGHT_GROUPS` optional, comma-separated external TestFlight group names. When set, the native CI lane assigns the processed build to those groups after App Store Connect marks it valid. When unset, CI inspects TestFlight state without changing group assignments. Existing builds can be inspected with `workflow_dispatch` input `testflight_ios_build_number`; set `assign_testflight_groups=true` only when the named external groups should be updated.

The existing VPS deploy secrets remain required for the backend half of the pipeline.

Expo/EAS remains the source of truth for the complete mobile runtime environment. The GitHub workflow also passes the non-secret QA bootstrap values (`APP_VARIANT`, `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_EAS_PROJECT_ID`, and `EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS`) into the OTA/build steps so `apps/mobile/app.config.js` always resolves the `qa` bundle id and update URL before EAS starts the remote job. Do not put mobile secrets in `EXPO_PUBLIC_` values.

## One-Time Setup

1. Link the mobile app to the correct Expo project.
2. Create the `qa` App Store Connect app for bundle id `com.nmc.circle.qa`.
3. Add yourself to Internal Testing in TestFlight.
4. Turn on automatic distribution for the internal QA group if you want new builds to appear automatically.
5. Configure the `preview` EAS environment with the dev VPS API URL.
6. Configure EAS Submit for the `qa` App Store Connect app.
7. Keep the App Store Connect API key active; CI uses it to create the temporary signing files and submit the binary.
8. Optional: configure EAS-managed remote iOS credentials for `com.nmc.circle.qa` from a trusted machine, then remove the CI local-signing injection after a non-interactive build proves the remote credentials work.

Recommended credential bootstrap:

```sh
cd apps/mobile
eas credentials --platform ios
eas build --platform ios --profile qa --auto-submit-with-profile qa --non-interactive --wait
```

If EAS says remote credentials are missing, keep using the CI local-signing lane until the remote credentials are fixed from a trusted machine with Apple Developer access.

## Daily Workflow

1. Commit and push to `dev`.
2. Wait for `.github/workflows/dev-vps-deploy.yml` to finish; for native changes this includes EAS build, EAS Submit, and App Store Connect/TestFlight processing.
3. If the commit was JS-safe:
   - relaunch the installed `qa` app
   - accept/download the update if prompted
   - test against the fresh VPS deploy
4. If the commit was native-affecting:
   - install/update the new `qa` build
   - test against the same VPS deploy

## Rollback

- Backend rollback: redeploy the last known-good VPS release.
- OTA rollback: republish the last known-good `qa` update instead of improvising a hotfix.
- Native rollback: reinstall the previous good TestFlight build or rebuild from the last good commit.

## Startup Crash Triage

Use this order when the iPhone app crashes at launch:

1. Check the `Mobile iOS bundle smoke` step in GitHub Actions.
2. Locally run `APP_VARIANT=qa EXPO_PUBLIC_API_BASE_URL=https://api.circle.nemec.app EXPO_PUBLIC_EAS_PROJECT_ID=3e59c39b-99f2-4ff9-a7f7-588390cd9d6d EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS=false pnpm --filter @circle/mobile exec expo export --platform ios --output-dir /tmp/circle-mobile-ios-qa-export`.
3. Run `pnpm --filter @circle/mobile typecheck` and `pnpm test`.
4. For physical-device dev-client issues, run `pnpm dev:mobile:device` and read Metro logs.
5. For TestFlight-only crashes, check Sentry first, then App Store Connect crash logs.

If Expo Go opens with native-module warnings, that is not the supported QA lane. Use a development client for local iPhone debugging and TestFlight for post-commit QA.

## Why This Shape

- The `qa` build stays stable on the phone and always targets the remote dev API.
- JS-only commits propagate quickly through EAS Update.
- Native-affecting commits force a new binary, which avoids OTA/native mismatch mistakes.
- Separate bundle ids let `development`, `qa`, and `production` builds coexist on the same iPhone.
