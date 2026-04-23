# Automatic Moderation Research And Implementation Plan

Status: proposed  
Date: 2026-04-22  
Scope: Circle v1 upload moderation pipeline, Apple-safe UGC handling, and manual-review escalation through the existing admin app.

## 1. Goal

Design a moderation system that:

- auto-handles a large percentage of clearly safe uploads,
- keeps clearly unsafe content out of the public feed,
- routes gray-area uploads into the existing admin moderation queue,
- preserves the current uploader-visible status model,
- satisfies Apple App Review requirements for user-generated content.

This document is intentionally implementation-oriented. It is not a generic moderation whitepaper.

## 2. Repo Baseline

### Already in place

- Upload lifecycle is already structured around Mux direct upload plus webhook truth.
- Public visibility is already separated from uploader visibility through `video_visibility`.
- Admin moderation routes and pages already exist:
  - `apps/api/src/routes/moderation.ts`
  - `apps/api/src/services/upload-service.ts`
  - `apps/admin/app/(protected)/moderation/page.tsx`
  - `apps/admin/app/(protected)/uploads/[uploadId]/page.tsx`
- Queue scaffolding already includes `moderationEnrichment`, which is the correct execution lane for automated moderation work:
  - `apps/worker/src/worker.ts`
  - `apps/api/src/queue/upload-jobs.ts`

### Missing or incomplete

- User report creation is still not implemented:
  - `apps/api/src/routes/reports.ts`
- Reports UI is placeholder-only:
  - `apps/admin/app/(protected)/reports/page.tsx`
- The automated classifier pipeline now exists in a Phase 1 MVP form and still needs calibration, spend enforcement, and rollout hardening.
- Reviewer evidence surfaces now exist in the admin queue/detail views, but they still need manual smoke coverage and future UX polish.
- There is no user-facing "block uploader" flow yet, which Apple may expect for abusive UGC experiences.

## 3. External Research Summary

### Apple requirements

As of the App Review Guidelines last updated on February 6, 2026, Apple requires UGC apps to include:

- a method for filtering objectionable material before posting,
- a mechanism to report offensive content and timely responses,
- the ability to block abusive users from the service,
- published contact information for users.

Apple also explicitly warns that apps used primarily for pornographic content, bullying, physical threats, or random/anonymous chat do not belong on the App Store.

Implication for Circle:

- we cannot rely on "manual moderation later" alone,
- we need both pre-publication filtering and post-publication reporting,
- we need a real abusive-user containment path,
- App Review notes must explain how review accounts can exercise reporting, moderation, and support contact paths.

### Age rating implications

Apple's age-rating documentation shows that user-generated content is a capability, while mature content descriptors drive the actual rating higher.

Implication for Circle:

- UGC alone does not force an extreme rating,
- but moderation must reliably keep sexual content, graphic violence, and comparable mature content out of the experience if we want a lower rating posture,
- App Store Connect answers must reflect the real shipped experience, not the intended one.

### Mux capabilities relevant to moderation

Mux provides:

- thumbnail generation at arbitrary time offsets,
- storyboard images and metadata generated from frames at regular intervals.

This is important because it lets Circle moderate representative frames without downloading and decoding the whole video inside our own workers. That is the best performance path for MVP.

### Moderation API capability comparison

#### Amazon Rekognition

What matters from the official docs:

- synchronous image moderation,
- asynchronous video moderation,
- hierarchical moderation labels,
- configurable confidence thresholds,
- custom moderation adapters.

Why it is a strong primary candidate:

- Circle can classify sampled Mux frames immediately with low pipeline complexity,
- the taxonomy is more useful than a single binary NSFW score,
- it supports a future upgrade path to deeper video review if frame sampling proves insufficient.

Important limitation:

- AWS explicitly notes that its moderation APIs are not exhaustive and do not detect illegal content such as CSAM.
- AWS pricing is not MVP-cheap if used as the default pass over every upload:
  - official image pricing examples show `$0.0010` per image for the first million images,
  - official stored-video content moderation example shows `$0.10/min`.

Inference:

- Rekognition remains a strong specialist or fallback vendor,
- but it is too expensive to be the default first-pass classifier for a cost-sensitive pet-project MVP.

#### Google Cloud Video Intelligence

What matters from the official docs:

- explicit-content detection is focused on adult content,
- it works on visual content only,
- it does not use audio.

Inference:

- this is too narrow to be Circle's primary moderation engine because Circle also needs coverage for non-sexual abuse classes such as hateful text in audio/transcript overlays, violent threats, and general Apple-safe content governance.

#### OpenAI moderation and transcription

What matters from the official docs:

- `omni-moderation-latest` moderates text and images, but not audio or video directly,
- the moderation endpoint is free for API users,
- `gpt-4o-transcribe` provides improved speech-to-text accuracy over earlier Whisper-era models.

Implication:

- OpenAI is the cheapest strong default for sampled-image plus transcript moderation,
- it still is not a direct video moderation engine, so frame sampling remains necessary,
- it can reduce vendor count because the same platform can handle sampled images and transcript text.

### Cost-first architecture implication

Given the explicit MVP cost constraint, the most economical viable default is:

- use free `omni-moderation-latest` on sampled Mux frames,
- use the cheaper `gpt-4o-mini-transcribe` for transcript generation when transcript moderation is enabled,
- keep Rekognition as an adapter-ready fallback for escalation, calibration, or future higher-throughput specialization.

## 4. Recommended Product Policy

Circle should not start with "AI decides everything."

The recommended launch policy is:

- auto-publish only clearly safe uploads,
- keep gray-area uploads hidden from the public feed and route them to manual review,
- auto-reject only for narrow, calibrated, repeatedly validated severe classes after we have local label data,
- always allow moderator override,
- always keep uploader-visible status honest.

This yields the highest safe automation rate without burning trust on false rejects.

## 5. Recommended Moderation Architecture

### 5.1 Decision model

Every upload should land in one of three internal outcomes:

- `green`: safe enough for auto-publish
- `gray`: hidden from public feed, manual review required
- `red`: immediately blocked from public feed, urgent manual review or calibrated auto-reject policy

Important:

- user-visible statuses do not need to change yet,
- internal outcomes should not be exposed as a new public taxonomy in v1.

Public/user-facing mapping:

- `green` -> `Published`
- `gray` -> `Under review`
- `red` -> `Under review` initially, or `Rejected` only once policy thresholds are proven safe

### 5.2 Pipeline stages

### Stage 0: preflight before Mux upload

Run a cheap server-authoritative preflight before issuing the Mux upload target:

- client extracts a small set of local preview frames, target `6-8`
- client uploads only those preview frames to the API
- API runs free-first sampled-image moderation on the preview frames
- if the result is clearly `red`, do not create or return the Mux upload target
- if the result is `green` or `gray`, allow the Mux upload to proceed

Why this is the best cost/safety tradeoff:

- blocks obviously bad uploads before paying Mux ingest/storage/delivery costs
- does not require routing the full raw video through your own server
- remains harder to bypass than client-only local moderation because the server makes the allow/block decision

Important limitation:

- preflight is only an early gate, not final truth
- it does not replace post-upload moderation because audio, missed frames, and client tampering still exist

### Stage 1: intake and abuse guardrails

Run immediately when the upload intent is created or client-complete is received:

- duration limit validation
- per-session upload quota
- duplicate-upload heuristics if feasible
- session-level abuse reputation
- previously banned session check

This is not semantic moderation. It is cheap abuse filtering.

### Stage 2: trigger automation after Mux readiness

When `video.asset.ready` lands:

1. persist the asset as `ready` plus self-visible shadow state as today,
2. enqueue a `moderationEnrichment` job,
3. avoid publishing immediately until the job finishes or explicitly yields `green`.

The queue already exists; we should use that surface instead of inventing another execution path.

### Stage 3: sample representative frames from Mux

Recommended MVP approach:

- use Mux storyboard metadata when available,
- sample 10 to 16 evenly distributed frames for a 15-second clip,
- force inclusion of early, mid, and late frames,
- keep a fallback path that requests thumbnails at explicit `time=` offsets.

Why this is the best MVP tradeoff:

- no full-video download into our worker,
- no local ffmpeg pipeline,
- deterministic and cheap,
- good enough to catch a large share of visual policy violations in short-form clips.

### Stage 4: visual moderation

Recommended MVP primary classifier:

- `omni-moderation-latest` on sampled Mux frames.

Recommended fallback / escalation classifier:

- Amazon Rekognition only if later calibration shows the free path is not adequate for recall or throughput.

Recommended behavior:

- aggregate per-frame labels into a single upload-level decision,
- use L1/L2 categories for policy,
- store top evidence frames and scores,
- treat "multiple suspicious frames across the clip" as materially stronger than a single weak hit.

Recommended initial thresholds:

- high-confidence severe sexual explicitness across multiple frames -> `red`
- medium-confidence suspicious sexual or graphic signals -> `gray`
- no concerning signals -> continue to next stage

This thresholding is a policy decision and should be versioned.

### Stage 5: transcript and text moderation

Recommended path:

1. transcribe audio with `gpt-4o-mini-transcribe`,
2. send transcript text to `omni-moderation-latest`,
3. optionally include uploader-entered metadata later if captions/titles are introduced.

Why this matters:

- a visually clean clip can still contain harassment, threats, hate, or sexual content in audio,
- Apple's policy concern is the shipped user experience, not only pixels.

Recommended cost control:

- keep transcript moderation behind a runtime flag,
- use the cheaper mini transcription tier by default,
- if spend spikes, degrade by keeping clearly non-green visual items manual while temporarily narrowing transcript coverage rather than blindly publishing.

### Stage 6: risk scoring and final decision

Inputs:

- visual moderation aggregate
- transcript moderation result
- session abuse/reputation score
- prior moderator actions on the same session
- post-publication report count if the upload is being re-reviewed

Decision rules:

- `green` only if all channels are green and session risk is low
- `gray` if any channel is uncertain or medium-risk
- `red` if any severe policy rule is hit or the session is already high-risk

Recommended first launch behavior:

- auto-publish green
- queue gray
- queue red as priority review, hidden from feed

Recommended later behavior after calibration:

- allow selected `red` classes to auto-reject if the false-positive rate is proven low enough

### 5.3 Do not moderate only once

Pre-publication automation is not enough.

Post-publication paths are also required:

- user reports
- moderator bans
- retroactive takedown when a published item later gets flagged
- policy-version reprocessing if thresholds or vendor strategy change

## 6. Apple Compliance Translation

To satisfy Apple's UGC expectations, Circle should ship all of the following:

- pre-publication filtering via the automated pipeline above
- report flow in product and API
- moderator response flow in admin
- abusive-user blocking
- published support/contact information
- community guidelines page linked from settings

Recommended concrete product additions:

- `POST /v1/reports` implementation
- report reason taxonomy
- user-visible report action on feed item and upload detail
- per-session or per-creator hide/block control in the client
- settings/legal surface with support email and guidelines link

Important nuance:

- the current admin-only `ban session` endpoint is necessary but not sufficient as the only interpretation of "block abusive users from the service"
- Circle should also give end users a way to stop seeing abusive uploader content

## 7. Gap Matrix

| Capability | Current repo state | Gap | Recommended phase |
| --- | --- | --- | --- |
| Preflight moderation before Mux upload | Not implemented | Need preview-frame API and upload gating | Phase 1 |
| Pre-publication manual moderation | Present via admin queue and moderation actions | No automated scoring before human review | Phase 1 |
| Upload self-visible shadow state | Present | None; preserve behavior | Preserve |
| Automatic visual moderation | Not implemented | Need frame sampling, free-first vendor integration, aggregation | Phase 1 |
| Automatic audio/text moderation | Not implemented | Need transcription plus text moderation pass with spend guardrails | Phase 1 |
| Reviewer evidence surface | Thin detail page only | Need evidence frames, transcript flags, policy version | Phase 1 |
| Auto-publish safe uploads | Not implemented | Need calibrated green path | Phase 2 |
| User report submission | Stub only | Need API, mobile action, admin handling | Phase 3 |
| User block/hide abusive uploader | Not implemented | Need client/product flow | Phase 3 |
| Selective auto-reject | Not implemented | Need calibrated severe-class policy | Phase 4 |

## 8. Decision Policy Table

| Signal pattern | Internal outcome | Public feed effect | Admin priority | Notes |
| --- | --- | --- | --- | --- |
| All channels clean, low-risk session | `green` | Hidden in Phase 1, eligible for auto-publish in Phase 2 | Normal | Safe default candidate |
| Mild or ambiguous visual signal | `gray` | Keep out of feed pending review | High | Human review required |
| Mild or ambiguous transcript signal | `gray` | Keep out of feed pending review | High | Covers threats, hate, harassment, sexual audio |
| Severe explicit visual signal on multiple frames | `red` | Keep out of feed immediately | Urgent | Manual confirmation initially |
| Medium-risk content plus repeat-offender session | `red` | Keep out of feed immediately | Urgent | Safer compound rule |
| Published item later accumulates reports | `gray` or `red` re-review | Potential retroactive hide | Urgent | Post-publication review path |

## 9. Data Model Recommendation

Keep the current public-state model simple. Do not overload uploader-facing statuses with classifier internals.

Recommended MVP schema additions:

- `moderation_run`
  - `id`
  - `video_asset_id`
  - `policy_version`
  - `status` (`queued`, `running`, `completed`, `failed`)
  - `outcome` (`green`, `gray`, `red`)
  - `visual_summary_json`
  - `transcript_summary_json`
  - `risk_summary_json`
  - `created_at`
  - `completed_at`
- optional lightweight additions on `video_asset` or `upload_intent`
  - `auto_moderation_outcome`
  - `auto_moderation_completed_at`

Use existing `moderation_audit_log` for final action history rather than building a second audit framework.

Why this is the right MVP shape:

- enough evidence for admin review,
- enough traceability to tune thresholds,
- still thin and reversible.

### 9.1 Schema sketch

Recommended enum shape:

- `moderation_run_status`
  - `queued`
  - `running`
  - `completed`
  - `failed`
- `moderation_outcome`
  - `green`
  - `gray`
  - `red`

Recommended `moderation_run` fields:

- `id uuid primary key`
- `video_asset_id uuid not null references video_asset(id)`
- `upload_intent_id uuid not null references upload_intent(id)`
- `policy_version text not null`
- `status moderation_run_status not null`
- `outcome moderation_outcome`
- `visual_summary_json jsonb`
- `transcript_summary_json jsonb`
- `risk_summary_json jsonb`
- `vendor_versions_json jsonb`
- `started_at timestamptz`
- `completed_at timestamptz`
- `created_at timestamptz not null`
- `updated_at timestamptz not null`

Recommended indexes:

- `(video_asset_id, created_at desc)`
- `(status, created_at)`
- `(outcome, completed_at desc)`

Recommended non-breaking contract additions:

- moderation queue item:
  - `autoOutcome`
  - `autoOutcomeUpdatedAt`
  - `hasAutomatedEvidence`
- upload moderation detail:
  - `policyVersion`
  - `primaryVendor`
  - `evidenceFrames[]`
  - `visualLabels[]`
  - `transcriptFlags[]`
  - `riskReasons[]`

## 10. API Sketch

Recommended additions without changing the current moderation action flow:

- `POST /v1/uploads/preflight`
  - accepts a small set of preview frames
  - returns `allow`, `manual_allow`, or `block`
  - only on allow/manual-allow should the client request/create the Mux upload target
- `GET /v1/moderation/queue`
  - extend payload with auto-moderation summary
- `GET /v1/moderation/uploads/:id`
  - dedicated detail endpoint with evidence payload
- `POST /v1/reports`
  - create report against `video_asset_id`
- optional later:
  - `POST /v1/moderation/uploads/:id/reprocess`
  - `POST /v1/feed/items/:id/hide-session`

The key design choice is to avoid forcing the admin app to reconstruct moderation detail from the generic queue payload alone.

Recommended runtime config additions:

- `moderationEnabled`
- `moderationPreflightEnabled`
- `moderationAutoPublishGreenEnabled`
- `moderationTranscriptEnabled`
- `moderationPrimaryVendor`
- `moderationEscalationVendor`
- `moderationMaxFramesPerUpload`
- `moderationDailySpendGuardUsd`

## 11. Admin Surface Recommendation

The existing admin app should become the gray-zone workstation, not a second moderation architecture.

Recommended additions to moderation detail:

- final auto outcome (`green`, `gray`, `red`)
- top visual labels with scores
- evidence frame thumbnails
- transcript excerpt with highlighted flagged spans
- policy version used
- session abuse history summary
- one-click override actions:
  - publish
  - keep under review
  - reject
  - ban session

Recommended queue sorting:

- `red` first
- report-driven items second
- oldest `gray` items next

## 12. Rollout Plan

### Phase 1: silent scoring only

Build the pipeline but do not let it auto-publish yet.

Deliverables:

- add preflight moderation before Mux upload target issuance
- enqueue moderation job on `video.asset.ready`
- sample Mux frames
- run free-first visual moderation
- run transcription and text moderation behind spend-aware runtime control
- persist `moderation_run`
- show evidence in admin

Success metric:

- moderators can compare AI output to real decisions and measure false positives/negatives.

### Phase 2: enable auto-publish for green uploads

Only after enough labeled examples exist.

Deliverables:

- policy thresholds from real moderator data
- auto-publish green uploads
- keep gray and red hidden pending review

Success metric:

- low manual overturn rate for green decisions
- materially reduced moderation queue load

### Phase 3: reports and abusive-user controls

Deliverables:

- implement `POST /v1/reports`
- feed/report actions in mobile
- block/hide uploader control
- report queue in admin

Success metric:

- Apple 1.2 story is complete end to end
- post-publication abuse can be contained quickly

### Phase 4: selective auto-reject

Only after calibration.

Deliverables:

- narrow severe-class auto-reject rules
- clear override and audit path
- monitoring for false rejects

Success metric:

- reject precision is high enough that reviewers rarely overturn red decisions

## 13. First Implementation Slice

The first implementation slice should stay narrow and map directly onto the current repo shape.

### Backend and worker touchpoints

- `apps/api/src/routes/uploads.ts`
  - add or extend preflight route before Mux upload creation
- `apps/api/src/services/upload-service.ts`
  - gate Mux upload creation behind preflight outcome
  - enqueue moderation enrichment when upload becomes `ready`
  - keep uploader-visible status behavior unchanged
- `apps/api/src/queue/upload-jobs.ts`
  - add scheduler entrypoint for moderation enrichment jobs
- `apps/worker/src/worker.ts`
  - keep the dedicated worker app as the canonical BullMQ processor entrypoint
- `apps/worker/src/moderation-jobs.ts`
  - implement frame-sampling orchestration and moderation decision execution
  - keep vendor adapter boundary narrow so the default path can stay OpenAI-first and a later Rekognition fallback can be added without rewriting the pipeline
- `apps/shared/upload-persistence.ts`
  - extend lifecycle reads with moderation run lookups if needed
- `apps/api/src/db/schema.ts`
  - add `moderation_run` persistence and indexes
- `apps/api/drizzle/*`
  - additive migration for new moderation tables/columns

### Admin touchpoints

- `apps/admin/app/(protected)/moderation/page.tsx`
  - surface auto outcome and priority order
- `apps/admin/app/(protected)/uploads/[uploadId]/page.tsx`
  - show evidence frames, classifier summary, transcript flags, and policy version
- `packages/contracts/src/admin.ts`
  - extend moderation queue/detail contracts with evidence fields

### Deferred from the first slice

- end-user report submission UX
- user block/hide UX
- auto-publish for green
- selective auto-reject

Those should remain phase 2+ work so the first slice can focus on evidence generation and moderator calibration.

## 14. Verification Plan For Phase 1

Before Phase 1 is considered complete, the following evidence should exist:

- route/service tests for preflight block vs allow behavior
- unit tests for decision aggregation from frame-level signals to upload-level outcome
- unit tests for transcript moderation aggregation
- worker tests for the `video.asset.ready` -> moderation job path
- contract tests for new admin response payloads
- manual admin smoke check confirming evidence is visible on an upload detail page
- manual API smoke check confirming a ready upload without completed moderation does not accidentally become public
- explicit verification that disabling transcript moderation via runtime config does not break the safety path and instead preserves manual review

Recommended command shape for the eventual implementation pass:

- targeted worker/service tests
- targeted contract tests
- targeted admin render tests if present
- then repo `typecheck`

Because this is moderation logic, the most important proof is not only green tests. It is a repeatable set of labeled fixtures:

- clearly safe clip
- clearly sexual clip
- clearly violent clip
- ambiguous clip that must route to manual review
- safe visual clip with unsafe spoken audio

## 15. Performance Strategy

Performance is a first-class design constraint.

Recommended choices:

- gate obviously bad uploads before Mux upload creation
- use Mux storyboards or thumbnails instead of full video downloads
- use free-first moderation on sampled frames for the hot path
- avoid running expensive full-video analysis on every upload
- reserve deeper review for gray cases, post-publication reports, or policy audits
- cap moderation job concurrency to protect queue stability
- keep moderation evidence payloads small and cacheable in admin
- keep paid transcription on the mini tier by default and behind a runtime flag

Target behavior for a 15-second clip:

- green uploads should be eligible for publication shortly after Mux readiness,
- gray uploads should enter the queue with enough evidence that a moderator does not need to reconstruct context manually.

Cost target:

- the default path should add near-zero marginal vendor cost to sampled-image moderation,
- obviously bad uploads should be blocked before Mux upload whenever preflight has high confidence,
- the only routine paid inference in the MVP path should be mini-tier transcription unless runtime config disables it.

## 16. Metrics To Track

- auto-publish rate
- gray-review rate
- manual queue volume
- green-to-manual overturn rate
- red-to-manual overturn rate
- report rate on auto-published uploads
- median and p95 time from `video.asset.ready` to final moderation outcome
- repeat-offender rate by session

Do not enable broader automation without these metrics.

## 17. Cost Appendix

This section is intentionally conservative. It uses only official published prices plus simple arithmetic on the proposed MVP shape.

### Rekognition image-first default cost

Official AWS pricing examples show image analysis at `$0.0010` per image for the first million images and stored-video content moderation at `$0.10/min`.

If Circle sampled 12 frames per 15-second upload and used Rekognition on every frame:

- 12 sampled frames x `$0.0010` = about `$0.012` per upload for visual moderation alone
- 1,000 uploads/day = about `$12/day`
- 30,000 uploads/month = about `$360/month`

This excludes:

- transcription cost
- storage/egress overhead
- retries
- post-publication reprocessing

If Circle instead used Rekognition stored-video moderation directly on every 15-second clip:

- `0.25 min` x `$0.10/min` = about `$0.025` per upload
- 1,000 uploads/day = about `$25/day`
- 30,000 uploads/month = about `$750/month`

Inference:

- Rekognition is acceptable as a fallback or escalation path,
- but it is not cheap enough to be the default classifier path for a hobby/MVP budget if upload volume grows.

### OpenAI-first default cost

Official OpenAI help states the moderation endpoint is free for API users.

That means:

- sampled-image moderation via `omni-moderation-latest` adds near-zero marginal moderation cost on the default path,
- the main routine vendor spend becomes transcription,
- using `gpt-4o-mini-transcribe` keeps that spend on the cheaper transcription tier.

Important caveat:

- the model docs price transcription in audio tokens, not a simple per-minute number on the page we reviewed,
- so the exact monthly transcription bill should be measured in staging with real clips before enabling transcript moderation broadly.

### Safe cost controls for MVP

Recommended hard controls:

- keep transcript moderation behind a runtime flag
- keep sampled frames bounded, target `8-12` not `20+`
- disable expensive fallback vendors by default
- enforce a daily spend guard in runtime config
- if spend guard trips, degrade to:
  - free sampled-image moderation
  - manual review for anything non-green
  - optional temporary transcript disable

This degradation path is acceptable for MVP because it fails toward more manual review, not toward unsafe publication.

### Example monthly scenarios

These are rough scenario estimates for intuition, not a bill guarantee.

Assumptions:

- average clip length: `15s` = `0.25` stored minutes
- average delivered watch time per upload over its lifetime: `5` minutes
- Mux basic storage 720p: `$0.0024/min-month`
- Mux basic delivery 720p: first `100,000` delivered minutes free, then `$0.0008/min`
- Rekognition comparison path: `12` sampled frames per upload at about `$0.012` per upload

| Uploads/day | Monthly uploads | Mux storage | Mux delivery | Rekognition visual default | OpenAI-first visual default |
| --- | --- | --- | --- | --- | --- |
| `100` | `3,000` | about `$1.80/mo` | about `$0/mo` | about `$36/mo` | near-zero marginal cost |
| `1,000` | `30,000` | about `$18/mo` | about `$40/mo` | about `$360/mo` | near-zero marginal cost |
| `10,000` | `300,000` | about `$180/mo` | about `$1,120/mo` | about `$3,600/mo` | near-zero marginal cost |

Inference:

- at low scale, Mux is cheap enough for a pet MVP,
- at mid scale, Mux delivery becomes noticeable but still manageable,
- Rekognition as the default visual pass becomes the wrong cost shape very quickly,
- OpenAI-first sampled-image moderation keeps the moderation side cheap while letting spend concentrate where it should: delivery and optional transcription.

## 18. Recommended Initial Decision

If implementation started today, the recommended first production slice would be:

1. add cheap preflight moderation before issuing the Mux upload target,
2. use the existing `moderationEnrichment` queue,
3. run Mux-frame sampling after `video.asset.ready`,
4. use `omni-moderation-latest` as the primary sampled-image classifier,
5. use `gpt-4o-mini-transcribe` plus OpenAI moderation for audio/text semantics,
6. persist evidence in a thin `moderation_run` table,
7. keep public visibility hidden unless the result is clearly green,
8. route all gray and red items into the current admin moderation UI,
9. keep Rekognition as a non-default fallback adapter rather than the MVP baseline,
10. implement reports and user block/hide before App Store submission.

## 19. Sources

- Apple App Review Guidelines: [developer.apple.com/app-store/review/guidelines/](https://developer.apple.com/app-store/review/guidelines/)
- Apple update on Guideline 1.2 clarification, February 6, 2026: [developer.apple.com/news/?id=d75yllv4](https://developer.apple.com/news/?id=d75yllv4)
- Apple age ratings: [developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions)
- Mux thumbnails in React Native: [mux.com/docs/frameworks/react-native-video-playback](https://www.mux.com/docs/frameworks/react-native-video-playback)
- Mux storyboard metadata: [mux.com/docs/guides/create-timeline-hover-previews](https://www.mux.com/docs/guides/create-timeline-hover-previews)
- Amazon Rekognition moderation: [docs.aws.amazon.com/rekognition/latest/dg/moderation-api.html](https://docs.aws.amazon.com/rekognition/latest/dg/moderation-api.html)
- Amazon Rekognition pricing: [aws.amazon.com/rekognition/pricing/](https://aws.amazon.com/rekognition/pricing/)
- Google Cloud explicit content detection: [docs.cloud.google.com/video-intelligence/docs/feature-explicit-content](https://docs.cloud.google.com/video-intelligence/docs/feature-explicit-content)
- OpenAI `omni-moderation-latest`: [developers.openai.com/api/docs/models/omni-moderation-latest](https://developers.openai.com/api/docs/models/omni-moderation-latest)
- OpenAI moderation endpoint pricing note: [help.openai.com/en/articles/4936833-is-the-moderation-endpoint-free-to-use](https://help.openai.com/en/articles/4936833-is-the-moderation-endpoint-free-to-use)
- OpenAI `gpt-4o-mini-transcribe`: [developers.openai.com/api/docs/models/gpt-4o-mini-transcribe](https://developers.openai.com/api/docs/models/gpt-4o-mini-transcribe)

## 20. Recommendation Summary

The best MVP-safe design is not "one AI model moderates videos."

The best design is:

- cheap preflight before Mux for obvious bad uploads,
- Mux-based frame sampling for speed,
- free-first sampled-image moderation for the default path,
- transcript moderation for semantic audio coverage,
- a strict green/gray/red decision engine,
- manual review through the existing admin UI,
- post-publication reporting and abusive-user controls for Apple compliance,
- vendor escalation only where the cheaper path is insufficient.

That gives Circle the best chance of staying cheap enough for an MVP without introducing a fragile custom video pipeline or pretending the model is more reliable than it is.
