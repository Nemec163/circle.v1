# Product-Ready Dev Build Plan

Date: 2026-06-09
Status update: 2026-06-10 — Phases A, B, C, D, E2/E3/E4, F1/F2/F4/F5/F6, F3, and G1-G5 implemented. Everything through G5 is deployed to the VPS dev stack; TestFlight delivery remains on the latest QA build with the expo-haptics native change. Sentry is live on both API and mobile (project nmc-vd/circlev1). Live smoke on commit `4d04b2f` proved API health/config, anonymous session creation, admin ingress protection, and self-visible shadow feed behavior. Live smoke on commit `dd5a43d` shows private-beta seed inventory at `30/30`; public-launch inventory is still below the `100+` target. Product-ready smoke now has opt-in mutating probes for Apple 1.2 UGC controls (`--exercise-ugc-controls`) and self-visible shadow upload UX (`--exercise-upload-shadow`). Current product-ready blockers: the dev VPS `DEV_VPS_ENV_FILE` has no working `OPENAI_API_KEY` and no Mux credentials, so AI moderation readiness is `degraded`; moderation calibration has `0/100` completed runs. Outstanding: provision OpenAI + Mux secrets and rerun E1 evidence/preflight smoke tests, collect the E4 calibration window (1–2 weeks of real moderation data) before flipping `RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED`, run the Phase F manual QA script on a physical iPhone, and decide the remaining deferred F7/F8 polish.
Scope: full-repo audit + execution plan to reach the target state:

1. Fully working, UI/UX-polished dev build on iPhone (TestFlight, existing `qa` lane)
2. Fully working moderation admin panel
3. Working, cheap, effective AI auto-moderation

This plan supersedes the stale `audit.md` (2026-04-23). It is ordered by dependency and risk, not by code ownership. Each phase lists concrete tasks with file paths and exit criteria.

## Audit Summary (verified 2026-06-09)

Quality gates: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm --filter @circle/admin build`, `pnpm format` — all pass. The April blockers (broken admin build, stub-auth exposure) are fixed: stub auth now fails closed outside localhost+development, OAuth (Google, JWKS, allowlist) is production-ready.

What works end-to-end today:

- Mobile: all 11 screens implemented (feed, record, upload, auth, onboarding, notifications inbox, profile, search, settings, permissions). Feed playback with HLS+MP4 fallback, swipe reactions, draft persistence, upload recovery.
- Backend: all 8 route groups implemented (session, config, feed, uploads, notifications, push-tokens, webhooks, moderation). Mux direct upload + webhooks + worker reconciliation.
- Auto-moderation Phase 1 (silent scoring) is fully implemented: preflight frame check, Mux storyboard frame sampling (8–12 frames), OpenAI visual moderation (free), `gpt-4o-mini-transcribe` + transcript moderation, green/gray/red aggregation, evidence persisted to `moderation_run`, admin evidence UI. Auto-publish is correctly disabled by default.
- TestFlight `qa` pipeline is mature (release contract codified, cert-rotation bounded, OTA-vs-native diff classifier).

Original blocking gaps from the 2026-06-09 audit, kept for traceability. The current implementation status is summarized above.

| # | Gap | Severity | Area |
|---|-----|----------|------|
| 1 | Push tokens never registered by the app — push is non-functional despite full backend support | Blocker | Mobile |
| 2 | Phase C Apple 1.2 report/hide flow needs recurring live acceptance evidence before each release | Major | API+Mobile+Admin |
| 3 | Admin moderation queue has no video preview and no pagination | Blocker | Admin |
| 4 | Auto-moderation live evidence and calibration are still blocked by missing OpenAI + Mux credentials; spend guard, request timeout, job watchdog, and stale-running recovery are code-covered | Major | Ops+Worker |
| 5 | Unsafe config defaults: `ADMIN_SESSION_SECRET` empty default, `ADMIN_AUTH_PASSWORD` hardcoded `change-me` | Major | Config |
| 6 | Sentry wired but not provisioned (no DSNs) — flying blind on a remote dev stack | Major | Ops |
| 7 | Mobile UX gaps: no draft preview before publish, no pull-to-refresh, no haptics, unclear upload-failure retry, no offline indicator, onboarding skip hidden on last step | Major | Mobile |
| 8 | Worker hygiene: feed-refill queue is a noop stub, soft-deleted rows never hard-deleted, recovery scan capped at 250 | Minor/Major | Worker |
| 9 | 7 dependency advisories (2 critical, both dev-tooling-only: vitest UI, shell-quote via react-devtools) | Minor | Deps |

Phase numbering of the auto-moderation rollout (from `docs/auto-moderation-execution-checklist.md`): Phase 1 is code-complete, but live evidence smoke is blocked until the dev VPS has OpenAI + Mux credentials; Phase 2 (auto-publish green) needs calibration data; Phase 3 (reports + block) is this plan's Phase B; Phase 4 (auto-reject) deferred.

## Live Smoke Findings (2026-06-10)

- Commit `4d04b2f` deployed successfully through `dev-vps-deploy.yml` run `27236875247`.
- Public API checks passed: `/health` = 200, `/v1/config` = 200, `POST /v1/session` = 201 with a 64-character opaque token.
- Public admin ingress is closed as expected: `https://circle.nemec.app/` = 401.
- Runtime moderation flags are safe for calibration: moderation/preflight enabled, auto-publish green disabled, `shadowPublishMode=manual`.
- Live upload smoke with a safe 1-second MP4 reached `ready + under_review`; another session did not see it in `/v1/feed`, while the owner did see it through `focusUploadId` with `viewerContext.relation=own_upload`.
- Live auto-moderation is not active yet: safe-frame preflight returns `decision=manual_allow`, `outcome=gray`, `reasonCodes=["visual_vendor_unavailable"]`; admin moderation stats show `totalRuns30d=0`.
- Current shared dev upload provider is `stub-api`, not Mux direct upload, because the deployed env has no Mux credentials.
- Live inventory is now `30`, meeting the private beta seed minimum of `30`; the public launch target remains `100+`.
- Commit `dd5a43d` fixed the feed-health metric so `liveInventoryCount` counts full eligible inventory instead of the bounded feed sample, and updated `seed:inventory` to satisfy required upload preflight frames.
- Seed recovery now has an executable operator path: `pnpm seed:inventory -- --dir ./seed-clips --target 30` imports local reviewed clips through the deployed upload API; add `--publish-reviewed` only after human seed-owner review.
- Product-ready live verification has a single operator command: `pnpm smoke:product-ready`. It fails when API health, admin ingress protection, AI/Mux readiness, seed inventory, playback integrity, or moderation calibration gates are not met, and now includes `nextActions` remediation hints for known blockers; use `-- --allow-blocked` only to collect evidence from a known-blocked dev stack.
- CI and the canonical dev deploy lane now verify migrations both statically (`pnpm validate:migrations`) and against a clean Postgres service (`pnpm validate:migrations:fresh`), so the fresh-database path is covered before deploy.
- 2026-06-10: `pnpm smoke:product-ready` also verifies the public support, privacy, terms, and community-guidelines URLs from the open API host return HTML with the expected Circle policy/support content. Settings now exposes signed-in account deletion through `DELETE /v1/account`; this immediately deletes auth/session/push/notification data and removes owned uploads from product surfaces while worker cleanup handles provider asset deletion and final local hard-delete.
- Pre-release Apple 1.2 evidence uses the opt-in mutating probe: `pnpm smoke:product-ready -- --allow-blocked --exercise-ugc-controls`. It creates a fresh anonymous smoke session, submits one report for the first feed item, verifies the report appears in the admin reports queue, dismisses that smoke report, hides the creator for the same viewer, and verifies the creator is absent from both `/v1/feed` and `/v1/feed/next`.
- Pre-release upload UX evidence uses the opt-in mutating probe: `pnpm smoke:product-ready -- --allow-blocked --exercise-upload-shadow`. It creates a fresh anonymous upload, verifies the owner sees it in `/v1/uploads` and through `/v1/feed?focusUploadId=...` with `viewerContext.relation=own_upload`, verifies another session cannot see it, then rejects the smoke upload through admin moderation cleanup.
- Auto-moderation calibration now has synthetic-safe labeled policy fixtures in `apps/shared/auto-moderation-fixtures.ts`, covering green, gray, red, transcript-only, child-safety, and spend-guard fallback cases. Product-ready gates also enforce the explicit green auto-publish threshold: 100+ calibration runs and measured green overturn rate <= 5%, with `greenDecisions` exposed as the denominator in admin stats and smoke output. The admin/API surface also exposes paginated calibration samples through `/v1/moderation/calibration-runs`, so operators can audit the concrete runs behind the aggregate gate. The worker now fails closed on green auto-publish unless the same 30-day calibration gate passes, even if `RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED` is turned on early. These checks do not replace the required live OpenAI/Mux calibration before green auto-publish.

---

## Re-audit (2026-06-10, second pass) — remaining work plan

Full-repo re-audit (4 parallel area audits + `pnpm validate` + live `pnpm smoke:product-ready`). Quality gates: all green (374 tests, lint, typecheck, format). Live smoke result: `blocked` — `ai_moderation_not_ready`, `mux_upload_provider_not_live`, `openai_api_key_missing`, `mux_credentials_missing`, `mux_webhook_secret_missing`, `moderation_calibration_sample_below_target`; warning `public_launch_inventory_below_target` (30/30 beta, 100+ public target). All previously claimed phase work (A–D, E2–E4, F1–F7, G1–G5, C1–C3, account deletion, legal pages, migration CI gates) was verified in code with no regressions. False alarms ruled out: push permission prompt is once-only (`hasPromptedForPushPermission()` in `apps/mobile/src/lib/push-notifications.ts:189`), `expo-haptics` needs no config plugin (already in the shipped TestFlight build), mobile Sentry DSN lives in the EAS `preview` cloud env (not `eas.json`).

### R1 — Ops unblock (critical path, requires operator; ~0.5 day + propagation)
- Provision `OPENAI_API_KEY`, `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, `MUX_WEBHOOK_SECRET` into the `DEV_VPS_ENV_FILE` secret; configure the Mux webhook to the public `/v1/webhooks/mux` URL; redeploy dev.
- Verify: `/v1/moderation/readiness` healthy, `uploadProvider=mux`, `pnpm smoke:product-ready` loses the 5 credential blockers.
- Everything in R4 (calibration) is serialized behind this.
- 2026-06-10: DONE. Keys promoted from local `.env.local` into `.env.vps.dev` → `DEV_VPS_ENV_FILE` secret (only the 4 keys changed); deploy run `27265605700` green. Live smoke now reports `AI readiness: ready; upload provider: mux`; the only remaining blocker is `moderation_calibration_sample_below_target`. UGC-controls probe passed against the live stack. Upload-shadow probe passed through real Mux direct upload (webhook verified end-to-end); for Mux mode the probe needs `CIRCLE_SMOKE_UPLOAD_FILE` pointing at a real clip — a safe synthetic one can be generated with `ffmpeg -f lavfi -i "testsrc2=size=720x1280:rate=30:duration=2" -f lavfi -i "sine=frequency=440:duration=2" -c:v libx264 -pix_fmt yuv420p -c:a aac output/smoke/safe-clip.mp4`.
- 2026-06-10 RESOLVED (later same day): the OpenAI project needed BOTH model-access entries (`omni-moderation-latest`, `gpt-4o-mini-transcribe` added to the project's Allowed models) AND account credits (quota errors surfaced once model access propagated; moderations 429s aggressively on a zero-balance account). After topping up, the worker self-healed via the 5-minute bootstrap scan with no redeploy: first live moderation runs completed `green` with `visual_clear`/`transcript_clear`, real per-category OpenAI scores in `visualLabels`, transcript `completed`, uploads correctly held in `shadow` by the calibration gate. Calibration counter moved to 2/100. Note: fresh OpenAI accounts are Tier 1 — concurrent moderation jobs can hit 429 (`OpenAI moderation request failed with 429.`); runs fail closed and bootstrap retries every 5 minutes, so this self-heals at dev volume but is worth remembering if seeding many clips at once.
- 2026-06-10 follow-up (historical): NEW BLOCKER `openai_project_model_access`. The provisioned key is valid but its OpenAI project (`proj_obasc8qQHnMz7BPKIJHg2HHm`) has a restricted model allowlist (only gpt-5.5, gpt-5.5-pro, gpt-audio, whisper-1, embeddings). `POST /v1/moderations` (model `omni-moderation-latest`) returns 403 and `gpt-4o-mini-transcribe` is `model_not_found`, from both the VPS and a local machine — not an IP/region issue. Live evidence: 3 seeded clips reached `ready + under_review` through real Mux; their moderation runs fail closed with `worker_failed` / "OpenAI moderation request failed with 403." and the worker bootstrap correctly re-enqueues them every 5 minutes. Fix (operator, OpenAI dashboard): in the project's Limits → Model access, allow `omni-moderation-latest` and `gpt-4o-mini-transcribe` (or lift the restriction / use a key from an unrestricted project). No redeploy needed — the worker self-heals on the next 5-minute bootstrap scan, and the 3 pending seed clips will produce the first calibration runs.

### R2 — Admin operational fixes (~1 day)
- Reports queue: add next-page link (`apps/admin/app/(protected)/reports/page.tsx:90-97` renders "More reports available" text with no control) — blocker for clearing >1 page.
- Upload detail (`apps/admin/app/(protected)/uploads/[uploadId]/page.tsx`): add the moderation action forms (publish/hide/reject/ban — reuse the queue forms), `error.tsx` + `loading.tsx` for the route, render `ModerationHotkeys`.
- Reports queue filters (reason/status) + search — major, not blocker.
- Optional (medium): paginated calibration-runs "view all" page behind the stats card; audit-log timeline view.

### R3 — Mobile polish remainder (~0.5–1 day, OTA-deliverable)
- Error boundaries around main screen query failures (feed/uploads/notifications) so an API error never renders a dead screen.
- Upload flow: replace silent disabled state on expired upload target with explicit copy + re-request CTA (`apps/mobile/app/upload/[id].tsx`).
- Minor a11y: action hints on feed loading/error states, report-reason validation message.
- Extend Maestro coverage opportunistically (report/hide flow, pull-to-refresh) — not gating.

### R4 — Auto-moderation live evidence + calibration (serialized after R1; ~0.5 day active + 1–2 weeks passive)
- Run the remaining checklist smokes (`docs/auto-moderation-execution-checklist.md`): admin evidence rendering, unsafe preflight upload gets no Mux target, transcript-disabled stays shadow.
- Collect 100+ completed moderation runs with real review decisions; watch the admin calibration card (`greenDecisions`, overturn rate).
- Flip `RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED=true` only when the card shows 100+ runs and green overturn <= 5% (the worker fails closed anyway, but flip on evidence, not on the gate).

### R5 — CI hardening (~0.5 day, parallelizable)
- Add Playwright web e2e to CI (currently manual-only).
- Gate the dev deploy on `pnpm smoke:product-ready -- --allow-blocked` evidence capture (full gating only after R1 removes credential blockers).

### R6 — Final acceptance (after R1–R4)
- Manual iPhone QA script (Phase F exit criteria) on a physical device against the live-Mux stack: cold start → onboarding skip → feed → record → preview → publish → push → deep link → report/hide → pull-to-refresh.
- Apple 1.2 evidence: `pnpm smoke:product-ready -- --exercise-ugc-controls --exercise-upload-shadow` green without `--allow-blocked`.
- Decision points: seed 70 more clips only if going public (beta is satisfied at 30); F8 stays deferred.

Sequencing: R1 first (operator); R2, R3, R5 in parallel immediately; R4 starts the day R1 lands and runs passively; R6 last. Active engineering ~2–3 days; calendar time dominated by the 1–2 week calibration window.

### R7 — Navigation & UX hardening to Instagram-level (~2–3 days, OTA-deliverable)

Verified root causes of the reported "screens overlap / back button returns to feed" UX (audited 2026-06-10):

- All 11 screens are siblings in ONE flat `<Stack>` (`apps/mobile/app/_layout.tsx:22-54`) with a 180ms cross-`fade` — section switches are stack pushes whose fade-in/fade-out overlap visually. There is no tab navigator at all; the bottom nav is a custom component doing `router.replace`/push.
- Back buttons are hardcoded destinations, not history: `notifications.tsx:59` → `/`, `profile.tsx:76` → `/`, `settings.tsx:86` → `/profile`, all via `router.replace` — so "back" from a section jumps to the feed regardless of where the user came from.
- No scroll preservation anywhere (feed loses position on every section switch because the screen unmounts).

R7.1 Tab architecture (the root fix): migrate to expo-router `Tabs` — `app/(tabs)/` with feed, search, notifications, profile as tabs (each its own stack; settings + uploads nest under profile's stack). Record and `upload/[id]` stay modals presented above the tab navigator (Instagram camera model). Adapt the existing bottom-nav component as the custom tab bar (keep badge + a11y labels).
R7.2 Back semantics: tab roots have NO back button; in-stack screens use `router.back()`; Android hardware back follows the per-tab stack, back on a non-feed tab root switches to feed, back on feed exits.
R7.3 Transitions: tab switches instant (no animation), in-stack pushes native slide; kill the cross-fade; keep `fade_from_bottom` only for the record/upload modals.
R7.4 Scroll/state preservation: comes free with Tabs (tab screens stay mounted); verify feed video pause/resume on tab blur/focus still works (`useFocusEffect` in `index.tsx`).
R7.5 Polish pass after the migration: consistent safe-area handling, headers with titles + chevron on nested screens (settings/uploads), audit every screen for dead-end states.
Note: the agent-audit claim that `/permissions` is "not registered" is wrong — expo-router auto-registers file routes; no fix needed.

### R8 — Recording/playback defects: upside-down video, no sound (~0.5–1 day + device QA)

Live evidence from the affected upload `3f107156` (Mux asset `Wf02302...`, 2026-06-10 12:31): source file is 720x1280 portrait HEVC **with a mono AAC audio track**; the delivered HLS has audio in every rendition and portrait dimensions with no rotation side-data. Conclusions:

- **No sound is a player bug, not a recording bug**: `feed-card.tsx:622-627` hardcodes `player.muted = true` and the feed has NO unmute control (the only sound toggle lives in the pre-publish draft preview). Audio is present in the stream end-to-end.
- **Upside-down is a recording orientation bug**: Circle locks the app to portrait (`app.config.js:6`), but Expo Camera 55's iOS recording path used physical `UIDevice.current.orientation` for non-responsive recordings. When a tester records while the phone is reclined or upside down, that physical orientation can be baked into the uploaded source after Mux transcodes it.

R8.1 Feed sound UX (Instagram model): tap video toggles mute with a flash overlay icon; global session-scoped sound state (first unmute keeps sound on across feed items); start muted by default. expo-video only (no new native module) → OTA. Verify on device that unmuted playback works with the iOS silent switch; if not, add `expo-audio` audio-session config (native change → ride the next TestFlight build).
R8.2 Orientation fix: keep `responsiveOrientationWhenOrientationLocked={false}` on `CameraView` and apply the repo patch for `expo-camera@55.0.18`, which records with the active UI orientation unless responsive orientation is explicitly enabled. Device QA: record holding the phone upright, reclined, and upside down; verify feed playback orientation after Mux for each.
R8.3 Regression guard: extend the upload smoke clip checks or Maestro flow to assert the draft preview orientation matches feed playback (manual QA checklist item until automated).

## Phase A — Foundations & safety (do first, ~1 day)

A1. Fail-fast config validation
- `packages/config/src/index.ts`: in production, refuse to boot when `ADMIN_SESSION_SECRET` is empty/short or `ADMIN_AUTH_PASSWORD` is `change-me` while stub-relevant; remove the hardcoded fallback.
- Tests covering safe/unsafe boot matrices.

A2. Provision Sentry for the dev stack
- Create `circle-api-dev` and `circle-mobile-dev` projects; set `SENTRY_DSN` in `.env.vps.dev` (via `DEV_VPS_ENV_FILE` secret) and `EXPO_PUBLIC_SENTRY_DSN` in the EAS `preview` environment.
- Trigger an intentional exception on both sides and confirm arrival (checklist in `docs/operations/sentry-setup.md`).

A3. Dependency advisories
- Bump `vitest` ≥ 3.2.6; add a pnpm override for `shell-quote` ≥ 1.8.4. Both are dev-tooling-only; do not let this block other phases.

Exit criteria: prod-mode boot with unsafe secrets fails with a clear error; Sentry receives events from API and mobile dev builds; `pnpm audit --audit-level critical` is clean.

## Phase B — Push notifications end-to-end (mobile blocker, ~1–2 days)

The backend (`/v1/push-tokens`, Expo dispatcher, dedupe) is done. Only the mobile half is missing, and `expo-notifications` is already a dependency, so this is OTA-deliverable (no native rebuild).

B1. Token registration
- `apps/mobile/src/lib/push-notifications.ts`: add `getExpoPushTokenAsync()` (guard for permissions granted + real device + `EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS`), POST to `/v1/push-tokens` after session is ready and on token rotation.

B2. Contextual permission prompt
- Request notification permission in-app at the documented "clear value moment": after the first successful upload reaches `processing`/`ready` (hook into the upload status flow), not on first open. `apps/mobile/app/permissions.tsx` copy already promises this.

B3. Notification behavior
- `apps/mobile/src/providers/app-providers.tsx`: enable `shouldSetBadge`; decide sound default (recommend on for `video_live`/`moderation_*`).

B4. Backend nicety (optional, minor): retry/backoff on Expo send failures in `apps/api/src/services/push-dispatcher.ts`.

Exit criteria: fresh install on a physical iPhone → record/upload → permission prompt appears post-upload → admin broadcast (`/v1/notifications/broadcast`) lands as a push on the device; deep link opens the right screen.

## Phase C — Reports & block (Apple 1.2 + admin queue input, ~3–4 days)

This is auto-moderation rollout Phase 3 and the single most important compliance gap. Status: code-complete with live hide-creator acceptance evidence as of 2026-06-10; keep live report/admin-queue/hide evidence current with `pnpm smoke:product-ready -- --allow-blocked --exercise-ugc-controls` before treating Apple 1.2 as launch-ready.

C1. API
- `POST /v1/reports` — body `{ videoAssetId, reason, details? }`, session-authenticated, rate-limited (e.g. 10/min/session), dedupe per (session, video). Persist to `report`, bump report counts used by the moderation queue ordering.
- `GET /v1/moderation/reports` — admin list of open reports joined with upload/moderation context; actions to dismiss/resolve (writes `moderation_audit_log`).
- `POST /v1/feed/creators/:creatorId/hide` — per-viewer hide list in `viewer_hidden_creator`, filtered in `feed-service.ts`.

C2. Mobile
- Three-dot overflow on feed card: "Report" (reason picker + optional text → `/v1/reports`, success toast) and "Hide videos from this creator" (→ hide endpoint, removes current card from queue).
- Settings: links to community guidelines / support / privacy (content exists in `docs/moderation/community-guidelines.md`; serve via a static legal page on the admin or API host).

C3. Admin
- Fill the empty `apps/admin/app/(protected)/reports/` route: open-reports queue with per-report context, dismiss/escalate actions, link into upload detail.

Exit criteria: report submitted from the phone appears in admin reports queue and raises the upload in the moderation queue; hidden creator's videos stop appearing in that viewer's feed; all actions audited.

## Phase D — Admin moderation panel to operational quality (~3–4 days)

D1. Video preview (blocker)
- Queue cards: render poster thumbnail (posterUrl is already in the payload). Detail page (`apps/admin/app/(protected)/uploads/[uploadId]/page.tsx`): embed an HLS player (hls.js or mux-player) for `playbackUrl` so moderators can watch before deciding.

D2. Pagination + filters
- Cursor pagination on `/v1/moderation/queue`; filters by outcome (green/gray/red), has-reports, status; search by upload id/session id.
- 2026-06-10: implemented and verified across API + admin UI. The queue supports cursor pagination, outcome/report/status filters, and upload/session id search while preserving active filters across pagination.

D3. Review ergonomics
- Keyboard shortcuts (j/k navigate, p publish, h hide, r reject, b ban with confirm), loading skeletons, error boundaries on fetch failures, optimistic action feedback.
- 2026-06-10: implemented for the moderation queue. Hotkeys are active on queue cards, `loading.tsx` keeps the queue scannable while server data loads, the protected admin segment has a retryable error boundary for fetch failures, and moderation action buttons expose pending state during server actions.

D4. Wire the reports queue from Phase C into navigation.

Exit criteria: a moderator can clear a 200-item queue without touching the URL bar: watch, decide via hotkeys, paginate; queue survives API errors gracefully.

## Phase E — Auto-moderation: verify, harden, calibrate (~2–3 days active + 1–2 weeks passive data collection)

Cost posture is already right (visual moderation free via OpenAI omni-moderation; transcription ~$0.001–0.003/clip; target < $5/day marginal). The work is hardening and calibration, not re-architecture. Do NOT integrate Rekognition now — it is the documented cost-prohibitive fallback; either delete the dead `RUNTIME_MODERATION_ESCALATION_VENDOR` wiring or leave it explicitly dormant.

E1. Run the 4 pending Phase 1 smoke tests (from `docs/auto-moderation-execution-checklist.md`): admin evidence rendering, shadow-not-in-feed, preflight block prevents Mux target, transcript-disabled stays shadow.

E2. Enforce the spend guard
- Track daily transcription spend (Redis counter keyed by date, estimated per-clip cost) in `apps/worker/src/moderation-jobs.ts`; when `RUNTIME_MODERATION_DAILY_SPEND_GUARD_USD` is exceeded, skip transcription (mark transcript summary `skipped_budget`, keep outcome conservative: never green without transcript when transcript is enabled-but-skipped → route to gray/manual).
- 2026-06-10: implemented and verified in [apps/worker/src/moderation-jobs.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/moderation-jobs.ts). The Redis-backed spend counter is keyed by date, reserves the configured per-clip estimate before transcription, records skipped transcript evidence as `transcript_daily_budget_exhausted`, and keeps the combined outcome gray/manual instead of green when transcript coverage is budget-skipped.

E3. Job robustness
- Add timeout to moderation enrichment (AbortController around OpenAI calls + BullMQ-level watchdog); on timeout mark run `failed` and let bootstrap recovery retry.
- 2026-06-10: implemented and verified in [apps/worker/src/moderation-jobs.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/moderation-jobs.ts) and [apps/worker/src/worker.ts](/Users/nmc/Documents/WORK-NMC/GitHub/NMC/circle.v1/apps/worker/src/worker.ts). OpenAI/Mux fetches are wrapped with `WORKER_MODERATION_REQUEST_TIMEOUT_MS`; BullMQ processing is guarded by `WORKER_MODERATION_JOB_TIMEOUT_MS`; stale `running` moderation runs older than 2x the job timeout are marked failed with `stale_running_run_recovered`, then bootstrap can enqueue a fresh moderation job.

E4. Calibration toward auto-publish (Phase 2)
- Track overturn metrics: auto-outcome vs. final moderator decision (query over `moderation_run` + `moderation_audit_log`; surface a small stats block on the admin moderation page).
- 2026-06-10: implemented aggregate stats plus paginated calibration sample listing. `/v1/moderation/calibration-runs` returns completed runs with outcome, risk reasons, transcript status, and latest later moderator decision; the admin moderation page shows the latest 10 samples and the API supports exporting up to 100 per page.
- 2026-06-10: worker-side green auto-publish now requires the calibration gate at runtime, not just in admin/product smoke checks. If the flag is enabled before the dev stack has 100+ completed runs and measured green overturn rate <= 5%, the upload remains shadowed/manual instead of becoming eligible.
- 2026-06-10: worker tests now pin the manual-review invariant for gray and red outcomes even after the calibration gate passes; only green can execute `auto_publish_green`.
- Collect 100+ moderated uploads on the dev stack; if green false-positive (moderator overturn) rate < 5%, freeze thresholds as a new policy version and set `RUNTIME_MODERATION_AUTO_PUBLISH_GREEN_ENABLED=true` on dev.
- Keep Phase 4 (auto-reject) deferred until post-calibration data exists.

Exit criteria: smoke tests pass; transcription halts at the daily budget without making unsafe content publishable; no moderation job can hang a queue; overturn stats visible in admin; auto-publish green enabled on dev once calibrated.

## Phase F — Mobile UX/UI polish pass (~4–6 days)

Two buckets: F1–F6 are "must feel right"; F7+ are stretch. Note `expo-haptics` is a new native module → schedule it so all native-affecting changes land in ONE TestFlight build (the diff classifier in `dev-vps-deploy.yml` will force a build anyway).

F1. Draft preview before publish — compose sheet in `apps/mobile/app/record.tsx` shows a playable preview (or at least first-frame thumbnail via `expo-video`) of the recorded clip; user confirms before upload.
F2. Pull-to-refresh on feed — `RefreshControl` on the FlatList in `apps/mobile/app/index.tsx`.
F3. Haptics — add `expo-haptics`; trigger on record start/stop, swipe reaction commit, publish, moderation notification arrival. (Native change → TestFlight build.)
F4. Upload failure UX — `apps/mobile/app/upload/[id].tsx`: always-visible retry CTA for retryable failures, clearer failure copy, auto-retry once on reconnect (network state is already tracked).
F5. Offline banner — surface the already-tracked `expo-network` state as a slim banner in the app chrome.
F6. Onboarding — allow skip on every step (`apps/mobile/app/onboarding.tsx`), add the light entrance animation from the `mobile_2026` prototype.
F7. Stretch polish: buffering spinner in `feed-card.tsx` PlayableVideo, skeleton loaders for feed/uploads/notifications, reaction badge spring animation, error/empty state visual hierarchy, notification badge count.
- 2026-06-10: notification badge count implemented for the mobile bottom nav. It reuses the notifications inbox query, caps the visible badge at `9+`, and keeps the full unread count in the accessibility label.
- 2026-06-10: skeleton loaders implemented for notifications and uploads using a shared mobile skeleton primitive, replacing text-only loading cards and keeping list layouts stable while data loads.
- 2026-06-10: feed loading now uses the same shared mobile skeleton primitive and mirrors the real feed card layout instead of showing a text-only loading state.
- 2026-06-10: reaction feedback badge now uses a native-driver spring animation on feed swipe/action commits, giving visible tactile confirmation without changing feed layout.
- 2026-06-10: feed playback buffering now has an in-frame spinner overlay (`feed.video-buffering`) driven by player status, and the feed empty/error screens now use consistent circle visuals, primary recovery actions, and clearer copy instead of text-only fallback states.
- 2026-06-10: feed cards now expose a visible `Next circle` rail button backed by the same paged feed queue state, giving VoiceOver/TalkBack users a non-gesture path to advance the feed.
F8. Explicitly deferred (decision): preset filters (warm/mono/vivid) and caption editing from the prototype — real scope (video processing pipeline / metadata model). Cut from this milestone; revisit after beta feedback.
- 2026-06-10: `docs/design/mobile-mvp-ui.md` now calls these prototype-only controls out as non-binding for this milestone, with explicit requirements before filters or creator-entered captions can be promoted.
- 2026-06-10: public support, privacy, terms, and community-guidelines pages are served from the open API host (`/support`, `/privacy`, `/terms`, `/community-guidelines`), and mobile settings defaults point to those URLs instead of placeholder `circle.app` links.

Exit criteria: e2e Maestro flows (`e2e/maestro/feed-smoke.yaml`, `record-surface.yaml`) pass; manual QA script on a physical iPhone covers: cold start → onboarding skip → feed scroll/swipe → record → preview → publish → push received → notification deep link → report a video → pull-to-refresh — all without dead ends.

## Phase G — Backend hygiene (parallelizable backlog, ~2–3 days)

G1. Remove or implement the noop feed-refill queue (`apps/worker/src/worker.ts`) — recommend remove; feed is lazy-loaded by design.
G2. Schedule hard-delete after soft-delete retention in cleanup jobs (`apps/worker/src/upload-jobs.ts`).
G3. Per-IP anonymous-session creation limit (e.g. 30/day/IP) in `apps/api/src/app.ts` rate limiting.
G4. De-dupe the double quota check in `apps/api/src/services/upload-service.ts:634-649`; surface `cancelUpload()` errors to logs instead of swallowing.
G5. Recovery scan: loop until drained instead of the fixed 250 cap (`apps/worker/src/worker.ts`).

## Sequencing & effort

```
Week 1:  A (1d) → B (1–2d) → C started (API first)
Week 2:  C finished → D
Week 3:  E active work; F started (group native changes → one TestFlight build)
Week 3+: E passive calibration runs in background (1–2 weeks of real moderation data)
Week 4:  F finished → G → full QA pass → calibrated auto-publish flip
```

Total active engineering: ~15–20 working days. Dependencies: C before D's reports view; E4 calibration needs C (reports feed signal) and real usage; F3 haptics should ride the same TestFlight build as any other native change.

Delegation note (per workflow): each numbered task above is sized to be one atomic `codex exec` prompt; phases A, B, C-API, G are clean Codex delegations; D and F benefit from design review before delegation.

## Verification gates (every phase)

- `pnpm validate` green (release policy, lint, typecheck, test, format).
- Push to `dev` → `dev-vps-deploy.yml` green, including smoke checks.
- Run `pnpm smoke:product-ready` against the deployed dev stack; `blocked` output is evidence to keep working, not a releasable state.
- Native-affecting phases: TestFlight build reaches `IN_BETA_TESTING`, manual smoke on a physical iPhone.
- Final acceptance: the Phase F QA script + a moderator clearing a real queue in admin + a full report→review→action round trip + auto-moderation overturn stats visible.
