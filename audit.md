# Circle v1 Audit Refactor Playbook

Date: 2026-04-23
Scope: current dirty worktree in `/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1`

This playbook turns the current application audit into an execution plan for refactor and launch-readiness work. It is intentionally ordered by risk, not by code ownership.

## Current State Summary

The app has a real MVP foundation: shared contracts, typed API client, authenticated session handling, upload status/recovery, Mux webhook handling, moderation queue/actions, runtime config, and a useful test suite.

It is not yet best-practice or launch-ready. The current blockers are:

- admin production build is broken
- security audit fails on high-severity dependency advisories
- formatting gate fails
- admin auth can be left in open stub mode on reachable environments
- reports and analytics surfaces are registered but not implemented
- several admin/mobile screens still expose scaffold or internal operational copy
- large service files make future changes risky

## Verification Evidence

Fresh checks gathered during the audit:

- `pnpm validate:migrations` passed: `apps/api/drizzle OK (10 file(s))`
- `pnpm typecheck` passed across the workspace
- `pnpm lint` passed
- `pnpm test` passed: `42/42` test files, `207/207` tests
- `pnpm format` failed: 24 files need Prettier
- `pnpm --filter @circle/admin build` failed on unresolved `./*.js` re-exports from `packages/contracts/src/index.ts`
- `pnpm audit --audit-level moderate` failed: 9 vulnerabilities, including high severity `drizzle-orm <0.45.2` and `fastify <=5.8.4`
- `git diff --check` passed
- no merge conflict markers were found
- `git diff --stat` showed a large dirty worktree: 64 tracked files changed, roughly 6073 insertions and 425 deletions, plus untracked files

Known test hygiene issue:

- API tests pass but emit Redis `ECONNREFUSED` noise for `::1:6379` / `127.0.0.1:6379`, which means some tests still reach for real Redis instead of fully isolated fakes.

## Stop-Ship Findings

### P0: Stub Admin Auth Can Become Real Admin Access

Files:

- `apps/admin/src/auth.ts`
- `apps/admin/app/api/auth/stub/route.ts`
- `apps/admin/app/sign-in/page.tsx`
- `packages/config/src/index.ts`

Problem:

`ADMIN_AUTH_MODE` defaults to `stub`. When the admin session secret is merely long enough and `ADMIN_AUTH_MODE !== oauth`, the stub route accepts any syntactically valid email and issues a signed moderator session. This violates the architecture requirement for real admin auth, allowlists, and role controls on any reachable admin environment.

Refactor direction:

1. Make stub auth explicitly development-only.
2. Fail closed when `NODE_ENV=production` or a public admin base URL is configured.
3. Require OAuth or an equivalent allowlisted provider before exposing admin outside local development.
4. Add tests proving stub auth cannot issue sessions in production-like environments.

Exit criteria:

- Public/admin deploy config cannot boot with stub auth enabled.
- Stub route returns 403 outside explicitly local/dev mode.
- Tests cover safe and unsafe auth modes.

### P1: Admin Production Build Is Broken

Files:

- `packages/contracts/src/index.ts`
- `packages/contracts/package.json`
- `apps/admin/next.config.mjs`

Problem:

`@circle/contracts` exports raw TypeScript while `packages/contracts/src/index.ts` re-exports `./admin.js`, `./config.js`, `./error.js`, `./feed.js`, and `./notification.js`. TypeScript accepts this pattern, but Next/Webpack resolves the raw package during `next build` and fails because those `.js` files do not exist.

Refactor direction:

1. Choose one package strategy:
   - build `@circle/contracts` to JS and export `dist`, or
   - keep source exports but make bundlers resolve the TypeScript modules correctly.
2. Prefer a real build artifact for shared packages if admin Docker images are intended to be production-like.
3. Add admin production build to PR CI.

Exit criteria:

- `pnpm --filter @circle/admin build` passes.
- `pnpm build` passes or intentionally documents excluded packages.
- PR CI catches future admin build failures.

### P1: Reports And Analytics Are Registered But Not Implemented

Files:

- `apps/api/src/routes/reports.ts`
- `apps/api/src/routes/analytics.ts`
- `apps/admin/app/(protected)/reports/page.tsx`
- `apps/admin/app/(protected)/videos/[videoId]/page.tsx`

Problem:

`POST /v1/reports` returns `REPORT_CREATE_NOT_IMPLEMENTED`, `POST /v1/analytics/events` returns `ANALYTICS_EVENTS_NOT_IMPLEMENTED`, and the protected reports page renders hardcoded fake data. This can mislead operators and gives the product a scaffolded feel.

Refactor direction:

1. Either implement report creation end to end, or hide/remove the reports UI from protected navigation until it is real.
2. Either implement analytics event ingestion with storage/retention rules, or unregister the route for MVP.
3. Replace fake admin metrics with empty states backed by real API responses.

Exit criteria:

- No protected admin page shows hardcoded operational data as if it were live.
- Not-implemented public routes are either implemented, hidden behind internal dev flags, or removed from route registration.
- Tests cover the selected behavior.

## High-Priority Refactor Tracks

### Track 1: Restore Quality Gates

Problem:

The workspace has passing typecheck/lint/tests but failing format. CI on PRs does not run the same gate set as dev VPS deploy.

Steps:

1. Run `pnpm format:write` or apply Prettier only to the 24 failing files.
2. Add `pnpm format` to `.github/workflows/ci.yml`.
3. Add `pnpm --filter @circle/admin build` to PR CI after the admin build blocker is fixed.
4. Keep `pnpm validate:migrations` in CI.

Exit criteria:

- `pnpm validate` passes locally.
- PR CI and dev deploy validation no longer disagree on format/build coverage.

### Track 2: Patch Security Advisories

Problem:

`pnpm audit --audit-level moderate` fails with 9 vulnerabilities. Two high-severity advisories are direct API dependencies:

- `drizzle-orm@0.44.7`, patched at `>=0.45.2`
- `fastify@5.8.4`, patched at `>=5.8.5`

Other advisories are transitive through Expo/BullMQ/drizzle-kit tooling:

- `@xmldom/xmldom@0.8.12` through Expo tooling
- old `uuid` through Expo `xcode` and BullMQ
- old `esbuild` through `drizzle-kit > @esbuild-kit`

Steps:

1. Patch direct API dependencies first: Fastify and Drizzle.
2. Re-run API tests and route tests.
3. Evaluate Expo SDK patch upgrades for the `@xmldom/xmldom` chain.
4. Evaluate BullMQ patch upgrade for the `uuid` chain.
5. Re-run `pnpm audit --audit-level moderate`.

Exit criteria:

- No high-severity direct runtime advisories remain.
- Any remaining transitive advisories are documented with owner, source, and upgrade path.

### Track 3: Remove Internal Copy From User-Facing UI

Files:

- `apps/mobile/app/index.tsx`
- `apps/mobile/app/record.tsx`
- `apps/mobile/app/uploads.tsx`
- `apps/mobile/app/profile.tsx`

Problem:

Some mobile screens expose implementation or launch checklist language, such as seed-content targets and operational mechanics. That makes the app feel unfinished even when the underlying state is valid.

Steps:

1. Replace internal operational copy with product-state copy.
2. Keep upload state explicit: uploading, processing, under review, published, rejected, failed.
3. Keep empty-feed copy honest without exposing internal launch thresholds.
4. Add component or state tests where copy maps to important product states.

Exit criteria:

- No external tester sees internal launch, seed, or implementation wording.
- Empty, upload, moderation, and failure states remain clear.

### Track 4: Fix Upload Creation Transaction Boundary

File:

- `apps/api/src/services/upload-service.ts`

Problem:

`createUpload` opens a Postgres transaction and awaits provider upload creation before local rows are inserted and committed. This holds database resources across network I/O and can orphan provider uploads if later DB work fails.

Steps:

1. Split quota/idempotency checks from external provider creation.
2. Avoid holding a DB transaction while awaiting Mux.
3. Add compensation or reconciliation for provider uploads that fail local persistence.
4. Preserve current session ownership, quota, and upload recovery behavior with tests.

Exit criteria:

- No Mux/network call happens inside a DB transaction.
- Failure cases are covered by tests.
- Existing upload status/recovery behavior is unchanged.

### Track 5: Split Oversized Service Files

Largest files observed:

- `apps/api/src/services/upload-service.ts`: 2231 lines
- `apps/api/src/services/session-store.ts`: 1676 lines
- `apps/worker/src/upload-jobs.ts`: 1044 lines
- `apps/worker/src/moderation-jobs.ts`: 944 lines

Problem:

These are not automatically wrong, but they are now large enough to slow review and increase regression risk.

Steps:

1. Do not split until tests are green and behavior is locked.
2. Extract by stable responsibility, not by arbitrary helper buckets.
3. Start with upload provider boundary, upload row mapping, notification builders, and session identity/password flows.
4. Keep public interfaces narrow and local to existing service callers.

Exit criteria:

- File sizes are reduced through responsibility extraction.
- No new framework-style abstraction is introduced.
- Tests still pass after each extraction.

### Track 6: Improve Test Isolation

Problem:

Tests pass but emit Redis connection errors. Passing tests with noisy infrastructure errors make real regressions easier to miss.

Steps:

1. Find tests that instantiate real feed/cache services without fake Redis.
2. Inject fake feed/cache/rate-limit services in route tests that do not explicitly test Redis behavior.
3. Keep dedicated Redis degradation tests, but assert/log intentionally.

Exit criteria:

- `pnpm test` passes without Redis `ECONNREFUSED` noise.
- Redis failure behavior remains covered by explicit tests.

### Track 7: Production Runtime And Docker Hygiene

Files:

- `apps/api/Dockerfile`
- `apps/admin/Dockerfile`
- `apps/worker/Dockerfile`
- `docker-compose.vps-dev.yml`

Problem:

API and worker containers currently install the full workspace and run TypeScript via `tsx` in production-mode containers. This is workable for dev VPS but not best-practice production runtime hygiene.

Steps:

1. Keep single-VPS Docker Compose explicitly dev-only.
2. Add real build/start artifacts for API and worker if these images are promoted beyond dev.
3. Avoid shipping unnecessary dev tooling in runtime images.
4. Document which deploy path is dev, preview, and production.

Exit criteria:

- Dev VPS remains usable.
- Production/preview deploy path does not depend on raw TS runtime unless explicitly accepted.

### Track 8: Repo Hygiene For Generated Native Artifacts

Problem:

`apps/mobile/ios/circle/Info.plist` is tracked while `apps/mobile/ios/` is ignored and many generated iOS files are untracked/ignored.

Steps:

1. Decide whether native iOS prebuild output is committed or generated.
2. If generated, remove tracked `Info.plist` from git and rely on Expo config.
3. If committed, commit the full required native project and update ignore rules.

Exit criteria:

- Repo does not partially track generated native output.
- Mobile build process is documented and reproducible.

## Recommended Execution Order

1. Fix admin build and shared package export strategy.
2. Patch Fastify and Drizzle advisories.
3. Run Prettier and align PR CI with deploy validation.
4. Lock down or remove stub admin auth for exposed environments.
5. Remove fake reports/analytics/admin placeholders from production surfaces.
6. Clean mobile product copy.
7. Fix upload transaction boundary.
8. Remove Redis test noise.
9. Split oversized service files in small behavior-preserving passes.
10. Clean Docker/runtime and native artifact policy.

## Standard Verification Loop

Run after each meaningful refactor slice:

```bash
pnpm validate:migrations
pnpm typecheck
pnpm lint
pnpm test
pnpm format
pnpm --filter @circle/admin build
pnpm audit --audit-level moderate
```

For upload or moderation changes, also include focused tests:

```bash
pnpm vitest run apps/api/test/uploads.test.ts apps/api/src/services/upload-service.postgres.test.ts
pnpm vitest run apps/api/test/private-beta-admin.test.ts apps/worker/src/moderation-jobs.test.ts
```

## Done Criteria

The refactor is complete only when:

- all standard verification commands pass
- admin build is included in PR CI
- security audit has no untriaged high-severity runtime advisories
- no externally reachable admin route can use open stub auth
- no protected admin UI shows fake operational data
- no user-facing mobile screen exposes internal implementation/checklist language
- tests pass without noisy infrastructure connection errors
- remaining large-file debt is either reduced or documented with owner and next split
