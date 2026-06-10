# Automatic Moderation Execution Checklist

Status: working draft  
Date: 2026-04-22  
Companion docs:

- [auto-moderation-research-plan.md](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/docs/auto-moderation-research-plan.md)
- [prd-auto-moderation-mvp.md](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/.omx/plans/prd-auto-moderation-mvp.md)
- [test-spec-auto-moderation-mvp.md](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/.omx/plans/test-spec-auto-moderation-mvp.md)

## Phase 1: Silent Scoring

- [x] Add preflight moderation route before Mux upload creation in [apps/api/src/routes/uploads.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/routes/uploads.ts)
- [x] Define client-to-API preview-frame payload for preflight moderation
- [x] Gate upload intent / Mux target issuance behind preflight outcome in [apps/api/src/services/upload-service.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/services/upload-service.ts)
- [x] Add moderation enums/tables to [apps/api/src/db/schema.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/db/schema.ts)
- [x] Add additive drizzle migration under [apps/api/drizzle](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/drizzle)
- [x] Extend persistence reads in [apps/shared/upload-persistence.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/shared/upload-persistence.ts) as needed
- [x] Add scheduler path for moderation jobs in [apps/api/src/queue/upload-jobs.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/queue/upload-jobs.ts)
- [x] Replace the obsolete API-side worker scaffold with the canonical dedicated worker app in [apps/worker/src/worker.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/worker.ts)
- [x] Implement moderation processor in [apps/worker/src/moderation-jobs.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/moderation-jobs.ts)
- [x] Implement OpenAI-first vendor adapter with a narrow interface so a later Rekognition fallback can be plugged in without refactoring the queue flow
- [x] Trigger moderation enrichment when upload becomes ready in [apps/api/src/services/upload-service.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/services/upload-service.ts)
- [x] Keep feed visibility blocked until moderation policy explicitly allows publication
- [x] Add runtime config flags for transcript moderation and spend guardrails
- [x] Enforce transcription spend guard in the worker
  - 2026-06-10: [apps/worker/src/moderation-jobs.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/moderation-jobs.ts) reserves a Redis daily spend estimate before transcription, records budget-skipped transcript evidence as `transcript_daily_budget_exhausted`, and keeps budget-skipped uploads gray/manual instead of green.
- [x] Add moderation request timeout, job watchdog, and stale-running recovery
  - 2026-06-10: OpenAI/Mux requests use `WORKER_MODERATION_REQUEST_TIMEOUT_MS`, BullMQ processing uses `WORKER_MODERATION_JOB_TIMEOUT_MS`, and stale `running` moderation runs older than 2x the job timeout are marked failed with `stale_running_run_recovered` before bootstrap starts a fresh moderation run.
- [x] Extend admin contracts in [packages/contracts/src/admin.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/packages/contracts/src/admin.ts)
- [x] Add admin evidence rendering to [apps/admin/app/(protected)/moderation/page.tsx](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/admin/app/(protected)/moderation/page.tsx)
- [x] Add upload detail evidence rendering to [apps/admin/app/(protected)/uploads/[uploadId]/page.tsx](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/admin/app/(protected)/uploads/%5BuploadId%5D/page.tsx)

## Phase 1 Verification

- [x] Route/service tests for preflight allow vs block behavior
- [x] Unit tests for frame aggregation logic
- [x] Unit tests for transcript moderation aggregation
- [x] Worker tests for ready-upload to moderation-job scheduling
- [x] Contract tests for admin payload additions
- [ ] Manual admin smoke check with evidence visible
  - 2026-06-10: blocked on shared dev because `OPENAI_API_KEY` and Mux credentials are missing; admin API is reachable, but `totalRuns30d=0` and queue items have no automated evidence.
- [x] Manual API smoke check proving ready uploads do not leak into the feed
  - 2026-06-10: safe stub upload `1e5ae5d3-bc9b-4bb6-a597-410d3e0426eb` reached `ready + under_review`; another session did not see it in `/v1/feed`, while the owner saw it through `focusUploadId` with `viewerContext.relation=own_upload`.
  - 2026-06-10: recurring smoke added via `pnpm smoke:product-ready -- --allow-blocked --exercise-upload-shadow`; live shared-dev run created upload `c5a9170f-a3b7-4a81-b5a0-23375f1719bf`, verified owner upload-list/focused-feed visibility, verified another session could not see it, then rejected it through admin cleanup.
- [ ] Manual API smoke check proving clearly unsafe preflight uploads do not receive a Mux upload target
  - 2026-06-10: blocked on shared dev configuration. Safe-frame preflight returns `manual_allow` / `gray` with `reasonCodes=["visual_vendor_unavailable"]`, so the OpenAI adapter is not active.
- [ ] Verify transcript moderation can be disabled without causing unsafe auto-publish
  - 2026-06-10: code/tests cover the conservative policy, but live verification needs OpenAI + Mux so a real moderation run exists.
- [x] `pnpm typecheck`
- [x] Targeted lint/test commands over changed files

## Phase 2: Green Auto-Publish

- [x] Create labeled moderation fixtures from real or synthetic-safe test assets
  - 2026-06-10: synthetic-safe policy fixtures live in [apps/shared/auto-moderation-fixtures.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/shared/auto-moderation-fixtures.ts) and are verified by [apps/api/src/services/auto-moderation-policy.test.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/services/auto-moderation-policy.test.ts). They pin the aggregation policy only; live OpenAI/Mux calibration is still required before enabling green auto-publish.
- [x] Measure green overturn rate from moderator review
  - 2026-06-10: `/v1/moderation/stats` now exposes `greenDecisions`, `greenOverturns`, and `greenOverturnRate`; the admin calibration panel and product-ready smoke report show the denominator so the 5% threshold is auditable instead of a context-free percentage.
  - 2026-06-10: `/v1/moderation/calibration-runs` now exposes paginated completed moderation samples with auto outcome, risk reasons, transcript status, and the latest later moderator decision; the admin calibration panel shows the latest samples so operators can audit the 100-run window behind the aggregate gate.
- [x] Add explicit policy thresholds for auto-publish
  - 2026-06-10: product-ready gates now require 100+ calibration runs and measured green overturn rate <= 5% before green auto-publish can be considered ready. The threshold is enforced in [scripts/product-ready-smoke.mjs](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/scripts/product-ready-smoke.mjs) and the admin QA gate in [apps/admin/src/product-ready-gate.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/admin/src/product-ready-gate.ts).
- [ ] Enable only calibrated green path
  - 2026-06-10: [apps/worker/src/moderation-jobs.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/moderation-jobs.ts) now fails closed even if `RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED=true`: green auto-publish also requires a 30-day calibration window with 100+ completed runs, at least one measured green moderator decision, and green overturn rate <= 5%. Live enablement is still pending OpenAI/Mux credentials and real calibration data.
- [x] Keep gray and red manual
  - 2026-06-10: [apps/worker/src/moderation-jobs.test.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/moderation-jobs.test.ts) now verifies gray and red automated outcomes stay shadowed/manual even when green auto-publish is enabled and the calibration gate passes. Only green can reach the `auto_publish_green` runtime path.

## Phase 3: Apple 1.2 Completion

- [x] Implement [apps/api/src/routes/reports.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/api/src/routes/reports.ts)
- [x] Add report action in mobile feed/upload detail
- [x] Add report queue handling in admin
- [x] Add user hide/block abusive uploader control
  - 2026-06-10: `POST /v1/feed/creators/:creatorId/hide` stores viewer-scoped hidden creators and feed selection filters them out; the mobile feed menu removes hidden creators from the visible queue.
  - 2026-06-10: live acceptance on the shared dev API passed: a fresh session hid creator `c2371ddf-6b38-4cfd-89b8-732b67ca0b54`; subsequent `/v1/feed` and `/v1/feed/next` responses did not return that creator.
- [x] Add recurring live Apple 1.2 smoke evidence
  - 2026-06-10: `pnpm smoke:product-ready -- --allow-blocked --exercise-ugc-controls` creates an isolated smoke session, submits one report, verifies that report appears in the admin reports queue, dismisses the smoke report, hides the reported creator, and verifies that viewer no longer receives the hidden creator.
- [x] Ensure support contact and guidelines are reachable from settings/legal surfaces

## Phase 4: Selective Auto-Reject

- [ ] Define narrow severe-class reject rules
- [ ] Require moderator override path for every automated reject
- [ ] Measure reject overturn rate
- [ ] Enable only after precision is acceptable
