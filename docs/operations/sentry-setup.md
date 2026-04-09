# Sentry Setup And Activation

Status: code-ready, provisioning pending  
Last updated: 2026-04-10

Circle already includes Sentry wiring for API and mobile. This document is the
activation checklist required to make crash reporting operational.

## 1. Projects Needed

Create separate Sentry projects for:

- `circle-api-staging`
- `circle-api-production`
- `circle-mobile-staging`
- `circle-mobile-production`

If account limits require fewer projects, keep staging and production DSNs
separate at minimum.

## 2. Environment Variables

Required env vars already exist in [.env.example](../../.env.example):

- `SENTRY_DSN` for the API
- `EXPO_PUBLIC_SENTRY_DSN` for the mobile app

## 3. Activation Steps

1. Create the Sentry projects.
2. Copy DSNs into staging secrets.
3. Deploy staging API and staging mobile build with those secrets.
4. Trigger one API exception and one mobile exception intentionally.
5. Confirm both events land in the correct project and environment.
6. Repeat for production secrets only after staging validation is complete.

## 4. Minimum Validation

- API startup still succeeds with DSN present.
- Unhandled API exception reaches Sentry with route context.
- Mobile startup still succeeds with `EXPO_PUBLIC_SENTRY_DSN` present.
- One intentional mobile test exception reaches Sentry from a review/dev build.

## 5. Ownership

- Runtime owner: API/admin operator for server DSNs.
- Mobile release owner: person producing EAS builds for beta and release.
- Rotation and key refresh cadence should be documented alongside other provider credentials.

## 6. What This Does Not Replace

Sentry is not a substitute for:

- physical-device QA
- upload/push smoke tests
- incident runbooks
- product analytics
