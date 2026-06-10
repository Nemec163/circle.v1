# Private Beta Smoke Checklist

Status: executable checklist  
Last updated: 2026-04-10

This checklist is the fastest path to clearing the remaining staging and
physical-device blockers before private beta.

## 1. Staging Infra Smoke

- deploy API, worker, and admin against staging secrets
- confirm CI/dev deploy has passed `pnpm validate:migrations:fresh` against a
  clean Postgres service; for staging branches, run the same command with
  `DATABASE_URL` pointed at the fresh branch
- verify `/health`
- create one signed-in session
- fetch runtime config
- fetch feed and confirm non-empty playable inventory
- create one upload intent
- confirm worker queue processing is alive
- confirm Mux webhook reaches the staging API

## 2. Device Smoke

Run on one recent iPhone and one recent Android device:

- first open lands in feed
- feed is not empty
- camera permission prompt appears only on record attempt
- microphone permission prompt appears only on record attempt
- record a clip
- upload a clip
- see upload progress
- background and reopen app
- recover upload status from `/upload/[id]` and `/uploads`
- confirm self-visible shadow text is understandable

## 3. Push And Deep Link Smoke

Run on at least one physical device:

- register push token successfully
- trigger an `upload_update` notification
- receive push while app is backgrounded
- tap push and confirm deep link opens the correct route
- confirm inbox item is marked read when opened from push

## 4. Review Build Smoke

- build a review/dev build with staging credentials
- confirm seeded feed inventory exists
- confirm upload status screen communicates `Under review` honestly
- confirm app does not depend on a live moderator for reviewer success

## 5. Exit Evidence

Capture and keep:

- date and build identifier
- device model and OS version
- pass/fail per checklist line
- screenshot or note for any failure
- owner who signed off the smoke run
