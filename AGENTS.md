# Circle v1 Agent Implementation Guide

This file is the project-level execution contract for AI coding agents working in this repository.

Primary architecture source of truth:
- [`docs/mobile-mvp-architecture.md`](./docs/mobile-mvp-architecture.md)

Primary execution backlog:
- [`IMPLEMENTATION_CHECKLIST.md`](./IMPLEMENTATION_CHECKLIST.md)

Use this file to avoid re-litigating settled decisions, overbuilding the MVP, or breaking the intended launch sequence.

## 1. Goal

Build the mobile MVP fast enough to validate the product, but with enough rigor that beta and public launch are not derailed by avoidable UX, moderation, or infra mistakes.

The product is not a generic social app.
It is a radically simple short-video experience:
- watch random circle videos
- record your own
- publish
- receive status/notification feedback

## 2. Order Of Truth

When making implementation decisions, use this precedence:

1. Direct user request
2. This `AGENTS.md`
3. [`docs/mobile-mvp-architecture.md`](./docs/mobile-mvp-architecture.md)
4. Existing code and tests

If code and architecture disagree, do not silently pick one.
Either:
- align code to the architecture, or
- update the architecture in the same change when the new direction is clearly better and still MVP-safe

## 3. Default Delivery Strategy

Build thin vertical slices, not disconnected infrastructure.

Preferred order:

1. Foundation and scaffolding
2. Read path
3. Record and publish
4. Notifications and moderation
5. Private beta gate
6. Public launch hardening

Do not jump ahead to public-launch hardening while earlier slices are still missing.

## 4. MVP Scope Gates

Assume the simplest acceptable implementation unless the task explicitly requires more.

### Build now

- Expo / React Native app
- Fastify API
- Postgres
- Redis/Valkey-compatible cache + queue
- Mux direct upload + playback
- Minimal admin panel
- Anonymous session model
- Feed, record, upload, moderation, notifications

### Do not add by default

- microservices
- GraphQL or tRPC
- custom video pipeline
- background-resumable uploads beyond the documented foreground retry path
- on-device FFmpeg processing
- social graph
- comments
- DMs
- creator profiles
- native rewrites
- ranking platform abstractions
- speculative event pipelines beyond documented MVP thresholds

## 5. Beta vs Public Launch

The project has two different bars. Do not confuse them.

### Private beta

Optimize for:
- fast feedback
- honest UX
- safe manual moderation
- recovery from common failures

Allowed simplifications in private beta:
- manual moderation can be stricter
- rate limits can carry more of the abuse load
- a smaller QA device set is acceptable
- public-launch attestation and edge hardening can remain deferred

### Public launch

Requires the documented hardening:
- edge/WAF baseline
- moderation SLA or trust-based auto-promote
- stronger abuse protection
- fuller accessibility coverage
- full compliance and store-readiness surfaces

## 6. First-User Experience Rules

These are non-negotiable because they decide whether the app feels alive.

- Never launch to external testers with an empty feed.
- Seed at least `30-50` clips before the first external tester.
- Before public launch, healthy playable inventory should rise above the seed minimum, target: `100+`.
- If inventory is genuinely empty, show an honest empty state with a clear CTA.
- A creator must always get explicit upload feedback.
- A creator must be able to see their own upload state even if the video is still shadowed from the public feed.
- Never make the user guess whether their upload vanished, failed, or is under review.

## 7. Upload Implementation Rules

These decisions are already made:

- Mux direct upload is the primary upload path.
- Mux webhook is the source of truth for asset readiness.
- `POST /v1/uploads/:id/client-complete` is only an optimistic hint.
- `GET /v1/uploads/:id` is the polling/recovery status endpoint.
- `GET /v1/uploads` should exist as a simple per-session upload list.
- `/upload/:id` is a critical UX screen, not an optional debug route.
- `/uploads` is the session-scoped “my uploads” recovery surface.

Upload UI must cover:
- upload progress
- processing
- moderation state
- retry/error handling
- self-visible shadow status

## 8. Feed Implementation Rules

Keep the feed simple first.

### Start with

- one pool: `feed_pool:default`
- per-session seen-set
- server-owned selection
- Redis fast path
- bounded Postgres fallback

### Do not start with

- region/language/cohort-specific pools unless reality requires them
- ranking systems
- experiment frameworks beyond what the architecture already states

Rules:
- avoid immediate repeats for the same session
- if inventory is too small, allow resurfacing only after cooldown
- do not hide a tiny inventory problem behind fake randomness

## 9. Moderation Rules

Moderation is a product surface, not just an admin feature.

- Manual moderation is acceptable for MVP.
- Shadowed uploads must be self-visible to their uploader.
- Public feed visibility and uploader visibility are separate concerns.
- Upload status must say `Under review`, `Published`, or `Rejected` explicitly.
- App Review must have a deterministic happy path.
- Do not rely on “a moderator might be awake” as the review strategy.

Before public launch, define:
- who moderates
- which timezone they cover
- what happens nights/weekends
- what the escalation path is

## 10. Session And Auth Rules

Anonymous sessions are real auth for MVP, not fake placeholders.

- use opaque high-entropy bearer tokens
- store only token hashes server-side
- never put tokens in URLs
- keep the anonymous model claimable later
- preserve a forward-compatible path to `POST /v1/session/claim`

Do not build full account auth unless explicitly requested.
But do not paint the schema into a corner that makes later claiming painful.

## 11. Permissions And Onboarding

Do not build a heavyweight onboarding flow.

Rules:
- first app open should land in the feed
- ask for camera/mic only when the user tries to record
- ask for notifications only after a clear value moment
- if permissions are denied, the app still needs a usable read path plus settings recovery

## 12. Testing And Verification Rules

Every meaningful feature slice should end with verification, not just code.

### Minimum expectation for implementation tasks

- add or update tests when behavior is important or failure-prone
- run the smallest relevant checks before claiming completion
- read test output instead of assuming success

### Phase-minded verification

- early slices: focused unit/component/contract tests
- private beta: smoke flows on one recent iPhone + one recent Android
- public launch: full documented QA matrix and load validation

If a task changes architecture, contracts, phases, launch gates, or implementation assumptions:
- update [`docs/mobile-mvp-architecture.md`](./docs/mobile-mvp-architecture.md) in the same change

## 13. Dependency And Complexity Rules

- No new dependency without a concrete need.
- Prefer built-in platform/library capabilities already chosen in the architecture.
- Reuse existing shared contracts and API client patterns.
- Prefer deletion over abstraction.
- Prefer one well-named module over a mini-framework.

When choosing between a simple local rule and a generic system, pick the simple local rule unless there is strong evidence otherwise.

## 14. Repo Hygiene Rules

- Keep `.env.example` current once environment variables exist.
- Keep migrations additive-first.
- Keep admin and API surfaces deployable independently if the architecture says so.
- Do not leave TODOs for critical UX states without implementing the state machine they refer to.
- Do not ship routes that exist in docs but have no clear user path.

## 15. What Agents Must Not Forget

- Seed content is part of launch readiness.
- Upload UX is part of launch readiness.
- Moderation UX is part of launch readiness.
- Store/review strategy is part of launch readiness.
- “Works technically” is not enough if the first user experience feels broken.

## 16. Default Agent Behavior

When asked to implement:
- start with the smallest end-to-end slice that creates user-visible progress
- prefer scaffolding that supports the next phase, not all future phases
- keep diffs reviewable
- do not invent a second architecture beside the one already documented

When unsure:
- choose the simpler option that matches this file and the architecture doc
- document the tradeoff briefly in code comments or docs if needed

## 17. Mobile Release Contract For Agents

The Canonical iPhone QA release path is the TestFlight `qa` lane documented in [`docs/mobile-dev-cicd.md`](./docs/mobile-dev-cicd.md) and enforced by [`.github/workflows/dev-vps-deploy.yml`](./.github/workflows/dev-vps-deploy.yml).

When the user asks to release an iPhone dev/QA build:
- use the `dev` branch and the `dev-vps-deploy.yml` workflow
- for normal code changes, commit and push to `dev`, then monitor the workflow to completion
- for an explicit rebuild without a native diff, dispatch `dev-vps-deploy.yml` with `force_mobile_ios_build=true`
- for an already-submitted build, dispatch `dev-vps-deploy.yml` with `testflight_ios_build_number=<number>` and `assign_testflight_groups=false`
- set `assign_testflight_groups=true` only when the user explicitly asks to update configured external TestFlight groups

Forbidden agent release paths:
- do not use iOS Simulator, downloaded simulator runtimes, Expo Go, Metro, local dev-client, or Xcode install as a TestFlight release path
- do not run ad hoc local `eas build`/`eas submit` for the shared QA lane when GitHub Actions can run the canonical workflow
- do not use the `development` or `production` EAS profile to satisfy an iPhone QA/TestFlight request
- do not add `--no-wait`; the release is not done until EAS Build, EAS Submit, and App Store Connect processing finish
- do not add `--what-to-test`; EAS maps it to a submission changelog and can block delivery on non-Enterprise accounts
- do not create new bundle IDs, App Store Connect apps, certificates, or profiles unless the user explicitly asks for setup rather than release
- do not rotate production signing assets from the QA recovery path

Required release evidence before claiming completion:
- GitHub Actions run URL and conclusion
- EAS iOS build id, build number, and `FINISHED` status
- EAS submission id and `FINISHED` status
- App Store Connect build id with `processingState=VALID`
- TestFlight beta detail with `internalBuildState=IN_BETA_TESTING`
- the target internal QA group is visible as all-build access, or configured external groups were assigned explicitly

If the canonical path fails, fix the pipeline or credentials and rerun the canonical path. Do not switch to simulator/dev-client/local install as a substitute for TestFlight delivery.
