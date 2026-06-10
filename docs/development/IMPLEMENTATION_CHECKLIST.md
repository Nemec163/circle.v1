# Circle v1 Implementation Checklist

This file is the execution backlog for the MVP.

Use it together with:

- [`AGENTS.md`](../../AGENTS.md)
- [`docs/mobile-mvp-architecture.md`](../mobile-mvp-architecture.md)

This is not a product wishlist.
It is the ordered build plan for getting from empty repo to private beta readiness, without overbuilding.

## How To Use This File

- Finish phases in order unless a task is explicitly marked as safe to parallelize.
- Prefer thin vertical slices that produce a working user-visible result.
- Keep one verification/integration lane free whenever work is parallelized; do not let implementation outrun lint/typecheck/test feedback.
- When a task changes architecture or scope, update the architecture doc in the same change.
- Do not start public-launch hardening while private-beta-critical flows are still missing.

## Status Legend

- `[ ]` not started
- `[-]` in progress
- `[x]` done
- `[!]` blocked

## Global Definition Of Done

A task is not done until:

- code exists
- the main happy path works
- key failure/recovery state works
- relevant tests/checks were run
- docs/contracts were updated if behavior changed

## Cross-Phase Rules

- Keep the feed working at all times.
- Keep upload status visible at all times.
- Never land a creation flow that gives the user no feedback.
- Build `private beta` readiness before `public launch` hardening.

---

## Phase 0: Foundation

Goal: repo, tooling, shared contracts, deploy surfaces, and execution scaffolding exist.

### 0.1 Repo Scaffolding

- [x] Create workspace layout:
  - `apps/mobile`
  - `apps/api`
  - `apps/worker`
  - `apps/admin`
  - `packages/contracts`
  - `packages/api-client`
  - `packages/config`
  - `packages/design-tokens`
- [x] Add root `package.json`, `pnpm-workspace.yaml`, and base TypeScript config
- [x] Add lint/format/test scripts at root
- [x] Check in the active Stitch design exports and token manifest used to seed `packages/design-tokens`
- [x] Add `.env.example` with all known variables

Done when:

- workspace installs cleanly
- root scripts run without placeholder failures

### 0.2 Shared Contracts

- [x] Create initial `Zod` contracts package
- [x] Define first DTOs for:
  - session
  - config
  - feed item
  - upload intent
  - upload status
  - notification
  - error envelope
- [x] Create typed API client package consuming those schemas

Done when:

- mobile and API can import the same contract definitions
- there is no duplicated DTO layer

### 0.3 API Skeleton

- [x] Create Fastify app
- [x] Add health endpoint
- [x] Add config loading and env validation
- [x] Add request logging and error shape
- [x] Add route modules scaffold:
  - session
  - config
  - feed
  - uploads
  - notifications
  - reports
  - moderation
  - analytics

Done when:

- API boots locally
- `/health` responds

### 0.4 Database And Migrations

- [x] Set up Drizzle + migration runner
- [x] Add initial schema for:
  - `device_session`
  - `user_profile`
  - `upload_intent`
  - `video_asset`
  - `video_visibility`
  - `notification`
  - `push_token`
  - `report`
  - `runtime_config`
  - `moderation_audit_log`
- [x] Add migration script and advisory-lock support
- [x] Verify migration path against a fresh database
  - CI and the canonical `dev-vps-deploy` validation job run
    `pnpm validate:migrations:fresh` against a clean Postgres service in
    addition to the static migration filename/journal check.

Done when:

- migrations apply cleanly from zero
- schema is reproducible without manual SQL steps

### 0.5 Redis / Queue Skeleton

- [x] Wire Redis/Valkey-compatible client
- [x] Add BullMQ worker skeleton
- [x] Run the queue worker from `apps/worker` so it can deploy and scale independently from the API
- [x] Add basic queue definitions:
  - feed refill
  - upload reconciliation
  - stale upload cleanup
  - moderation enrichment placeholder

Done when:

- worker boots
- one test job can enqueue and process successfully

### 0.6 Mobile Shell

- [x] Create Expo app shell
- [x] Add Expo Router
- [x] Create routes:
  - `/`
  - `/record`
  - `/notifications`
  - `/profile`
  - `/uploads`
  - `/upload/[id]`
  - `/settings`
  - `/permissions`
- [x] Wire shared API client
- [x] Add state foundations:
  - TanStack Query
  - Zustand
  - SecureStore

Done when:

- app boots on simulator/device
- route shell navigation works

### 0.7 Admin Shell

- [x] Create Next.js admin shell
- [x] Add auth stub
- [x] Add placeholder pages:
  - moderation queue
  - reports
  - upload/video detail
  - runtime config
- [x] Deployable service stub exists

Done when:

- admin app boots
- protected route scaffold exists

### 0.8 Seed Content Plan

- [x] Decide who owns seed-content creation
- [x] Decide how seed clips enter the system:
  - same mobile flow
  - small admin-assisted import
- [x] Set target: at least `30-50` clips before first external tester
- [x] Write a short seed checklist:
  - count
  - status
  - owner

Done when:

- the plan is concrete enough that someone can execute it without more decisions

### 0.9 CI / Deploy Basics

- [x] Add GitHub Actions for:
  - install
  - lint
  - typecheck
  - unit tests
  - migration validation
- [x] Configure API deploy target
- [x] Configure worker deploy target
- [x] Configure admin deploy target
- [x] Configure mobile build profiles

Done when:

- CI runs on PR
- at least preview deploy paths are understood and scripted

---

## Phase 1: Read Path First

Goal: a seeded user can open the app and watch videos smoothly.

### 1.1 Authenticated Session

- [x] Implement signed-in session issuance through `POST /v1/session/claim`, `POST /v1/session/email/register`, and `POST /v1/session/email/login`
- [x] Generate opaque high-entropy token
- [x] Store hashed token only
- [x] Persist token in SecureStore on mobile

Done when:

- fresh install can create and reuse a session

### 1.2 Runtime Config

- [x] Implement `GET /v1/config`
- [x] Add binary-default fallback config in mobile
- [x] Use config for:
  - recording limits
  - feature flags
  - moderation text
  - maintenance text

Done when:

- app works online with server config
- app can render safe shell offline with defaults

### 1.3 Feed Data Path

- [x] Implement `GET /v1/feed/next`
- [x] Implement session-scoped `GET /v1/feed` finite inventory response
- [x] Start with one pool: `feed_pool:default`
- [x] Add per-session seen-set
- [x] Add bounded Postgres fallback if Redis is empty
- [x] Handle true empty inventory honestly

Done when:

- seeded inventory can be served without immediate obvious repeats
- empty state is intentional, not an error artifact

### 1.4 Feed UI

- [x] Build vertically paged feed UI
- [x] One active player only
- [x] One next-item preload only
- [x] Poster-first rendering
- [x] Empty state UX
- [x] Loading skeletons
- [x] Error recovery CTA

Done when:

- user can open app and watch seeded content end-to-end

### 1.5 Feed Performance

- [x] Wire TTFF/rebuffer instrumentation
- [!] Validate one low-cost MP4 fallback in staging
- [x] Implement feature-flag gate for fallback
- [!] Confirm iOS/Android swipe targets are at least directionally achievable

Done when:

- performance path is measurable
- fallback decision is real, not hypothetical

### 1.6 Phase 1 Verification

- [x] Session creation test
- [x] Feed contract test
- [x] Feed selection / seen-set test
- [!] Mobile happy-path smoke:
  - open app
  - get session
  - watch first clip
  - swipe next

Phase 1 exit criteria:

- app can reliably open to a non-empty seeded feed
- first-user read path feels alive

---

## Phase 2: Record And Publish

Goal: a user can record, upload, track status, and understand what happened.

### 2.1 Permissions And Recording

- [x] Build permission prompts and recovery path
- [x] Request camera/mic only on record intent
- [x] Record short vertical clip
- [x] Save local draft/temp file

Done when:

- user can start and complete a recording without dead ends

### 2.2 Upload Intent + Direct Upload

- [x] Implement `POST /v1/uploads`
- [x] Issue short-lived upload grant
- [x] Enforce per-session upload quotas
- [x] Upload directly to Mux
- [x] Persist upload intent id and resumable info locally if supported

Done when:

- recording can become an active upload

### 2.3 Upload Status API

- [x] Implement `GET /v1/uploads/:id`
- [x] Implement `GET /v1/uploads`
- [x] Implement `POST /v1/uploads/:id/client-complete` as hint only
- [x] Keep Mux webhook as source of truth

Done when:

- client can recover upload status after app restart
- user can see all recent uploads for current session

### 2.4 Upload Status UI

- [x] Build `/upload/[id]` state machine:
  - uploading
  - processing
  - under review
  - published
  - rejected
  - failed/retry
- [x] Build `/uploads` simple session upload list
- [x] Add entry point to reach uploads list again later

Done when:

- a user who uploads a clip is never left wondering what happened

### 2.5 Mux Webhook + Reconciliation

- [x] Implement webhook verification
- [x] Persist upload/asset transitions
- [x] Add reconciliation job
- [x] Add stale upload cleanup job

Done when:

- upload lifecycle converges even after client crash or missed hint call

### 2.6 Self-Visible Shadow

- [x] Ensure uploader can see own upload state immediately
- [x] Keep public feed visibility separate from uploader visibility
- [x] Ensure moderation status text is explicit

Done when:

- first upload does not feel like it disappeared

### 2.7 Retention Cleanup

- [x] Implement basic eligible/delete-candidate cleanup rules
- [x] Do not overbuild hot/cold mechanics in code initially

Done when:

- low-value failed/unused uploads do not accumulate forever

### 2.8 Phase 2 Verification

- [x] Upload lifecycle tests
- [x] Recovery tests
- [x] Webhook verification tests
- [!] Mobile smoke:
  - record
  - upload
  - see progress
  - see review state
  - reopen app and recover status

Phase 2 exit criteria:

- first creator journey is understandable, recoverable, and not emotionally broken

---

## Phase 3: Notifications And Moderation

Goal: moderation operations work, and users receive meaningful feedback.

### 3.1 Notification Pipeline

- [x] Implement push token registration
- [x] Implement inbox list
- [x] Support notification types:
  - [x] `upload_update`
  - [x] `video_live`
  - [x] `moderation_action`
  - [x] `product_broadcast`
- [x] Wire deep links

Done when:

- user can receive and open meaningful notifications

### 3.2 Moderation Queue

- [x] Build moderation queue in admin
- [x] Show newest uploads/reports first
- [x] Support actions:
  - approve/publish
  - hide
  - reject
  - ban session
- [x] Record audit log

Done when:

- a moderator can actually clear a queue without manual DB work

### 3.3 Runtime Config Controls

- [x] Add runtime config editing for:
  - upload enable/disable
  - feed enable/disable
  - shadow mode
  - fallback policy

Done when:

- operational levers exist without redeploying code

### 3.4 Moderation Policy And Ownership

- [x] Write community guidelines
- [x] Write moderator escalation guide
- [x] Decide moderation ownership:
  - who reviews
  - timezone
  - night/weekend plan

Reference docs:

- `docs/moderation/community-guidelines.md`
- `docs/moderation/escalation-guide.md`
- `docs/moderation/ownership-model.md`

Done when:

- moderation is an owned operation, not an abstract feature

### 3.5 Phase 3 Verification

- [!] Notification delivery test
- [!] Deep link test
- [x] Moderation action test
- [x] Shadow -> published transition test

Blocked by: physical-device push / app-open verification and review-build validation.

Phase 3 exit criteria:

- moderation and feedback loop are operationally real

---

## Phase 3.5: Private Beta Gate

Goal: safe, honest beta release for a limited external cohort.

### Required

- [!] Seed content ready
- [!] Feed not empty
- [x] Upload status screen polished
- [x] `/uploads` recovery flow works
- [x] Self-visible shadow validated
- [x] App Review / reviewer-safe strategy chosen
- [!] Permission flow validated
- [x] Empty state UX validated
- [x] Support inbox live
- [x] Store metadata/assets drafted enough for the next step
- [!] Basic crash reporting active
- [x] Rollback path understood

Blocked by:
- seed content production + moderation signoff
- physical-device permission + push QA
- Sentry wiring is in code for API + mobile, but production/private-beta DSNs and project provisioning are still required

Reference docs:

- `docs/release/app-review-strategy.md`
- `docs/release/store-metadata-draft.md`
- `docs/release/private-beta-smoke-checklist.md`
- `docs/operations/sentry-setup.md`

### Nice To Have, Not Required For Private Beta

- [ ] Full attestation rollout
- [ ] Full edge/WAF stack
- [ ] Full device matrix
- [ ] Full accessibility audit
- [ ] Heavy analytics rollups

Private beta release criteria:

- a new user can watch seeded content
- a new user can record and upload
- that user can later find their upload again
- the team can moderate and communicate status

---

## Phase 4: Public Launch Hardening

Goal: harden what already works; do not invent new product scope here.

- [ ] Edge/WAF baseline
- [ ] Stronger attestation/reputation path
- [ ] Moderation SLA and trust-based auto-promote
- [ ] Full accessibility audit
- [ ] Full QA matrix
- [ ] Load and resilience testing
- [ ] Public compliance checklist
- [ ] Final store assets and submission polish

Public launch exit criteria:

- launch operations are staffed
- compliance surfaces are live
- abuse protections are active
- public traffic will not immediately knock over the app

---

## Non-Code Artifacts Required Before Beta/Public Launch

### Before private beta

- [x] `.env.example`
- [x] seed content tracker
- [x] support inbox
- [x] basic rollback notes

### Before public launch

- [x] Privacy Policy text + URL
- [x] Terms of Service text + URL
- [x] Community Guidelines text
- [x] moderator escalation guide
- [x] “everything is down” runbook
- [ ] final App Store / Play metadata assets

---

## Default Task Selection For Agents

When choosing the next task, prefer this order:

1. unblock the current phase
2. complete the unhappy path for an already-started slice
3. complete verification for the current slice
4. only then move to the next phase

Never choose a “future scalability” task over a missing current user journey.
