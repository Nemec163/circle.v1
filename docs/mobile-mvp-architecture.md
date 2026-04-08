# Mobile MVP Architecture

Status: proposed  
Date: 2026-04-09  
Scope: iOS + Android mobile app with parity to the current web product, optimized for the fastest possible launch without sacrificing UX quality, stability, or perceived performance.

## 1. Product Goal

Build a mobile app that feels closer to short-form native video apps than to a wrapped website:

- open fast
- render fast
- swipe fast
- record fast
- upload reliably
- avoid visible jank, dropped frames, and fragile edge cases

The app should preserve the current core idea:

- watch a random short "circle" video
- record and publish your own circle video
- switch camera
- receive notifications
- keep the experience radically simple

## 2. Priorities

Priority order for every technical decision:

1. Ship fast while the idea is hot.
2. Keep the UI smooth on real mid-range devices.
3. Minimize crash surface and vendor/infra complexity.
4. Keep the stack easy to evolve after launch.

## 3. Non-Goals for MVP

Not in v1 unless they become launch blockers:

- live streaming
- in-app video editing
- complex onboarding
- social graph / following
- comments UI
- DMs
- desktop app
- custom video pipeline on our own servers
- separate native iOS and Android codebases

## 4. Final Stack Decision

### 4.1 Mobile

- `Expo SDK 55`
- `React Native 0.83`
- `React 19.2`
- `TypeScript`
- `Expo Router`
- `TanStack Query`
- `Zustand`
- `expo-camera`
- `expo-video`
- `expo-notifications`
- `expo-secure-store`
- `expo-file-system`
- `React Native Testing Library`
- `jest-expo`
- `Maestro` for mobile smoke E2E

### 4.2 Backend

- `Node.js 22 LTS`
- `Fastify`
- `TypeScript`
- `PostgreSQL`
- `Drizzle ORM`
- `Zod`
- `BullMQ`
- `Upstash Redis`

### 4.3 Media

- `Mux Video`

Use Mux for:

- direct uploads from device
- transcoding
- playback URLs
- thumbnails / posters
- asset readiness webhooks

Cost-aware media decision:

- keep `Mux` as the default MVP video provider
- use `basic` quality for on-demand video
- capture at `720x1280`
- do not enable paid extras unless a product need is proven

Why Mux still wins even under cost pressure:

- as of **2026-04-09**, official Mux pricing for `basic` on-demand video starts at `$0.0024/min-month` for 720p storage
- the first `100,000` delivery minutes per month are free
- after that, 720p basic delivery starts at `$0.0008/min`
- Mux automatic cold storage discounts storage by `40%` after 30 days without views and `60%` after 90 days

Compared to current official Cloudflare Stream self-serve pricing:

- Cloudflare Stream storage is `$5 / 1,000 stored minutes` = `$0.005/min-month`
- Cloudflare Stream delivery is `$1 / 1,000 delivered minutes` = `$0.001/min`

Conclusion:

- for this short-video MVP, Mux remains the best speed/quality/cost default
- we should optimize retention and feature flags before swapping providers

### 4.4 Deploy / Ops

- `EAS Build`
- `EAS Submit`
- `EAS Update` for JS-only hotfixes
- `Railway` for API and admin deployment
- `Neon` for Postgres
- `Sentry` for crash/error tracking

### 4.5 Minimal Admin / Moderation

- `Next.js`
- `TypeScript`
- `shadcn/ui`

This is mandatory for UGC. A video product without moderation tooling is not launch-ready.

## 5. Why This Stack Wins for MVP

### 5.1 Why Expo + React Native

This gives the best balance of:

- one mobile codebase
- fast development
- mature camera/video/push tooling
- store-ready delivery workflow
- ability to drop into native code later if a specific bottleneck appears

Important current facts from official Expo docs:

- Expo SDK 55 was released on **February 25, 2026**.
- SDK 55 includes `React Native 0.83` and `React 19.2`.
- New projects can be created with `create-expo-app --template default@sdk-55`.
- `Expo Router` is the recommended router for Expo projects.
- `expo-video` supports preloading and caching on Android and iOS, but iOS cache support has limitations for HLS playback.

### 5.2 Why Not Flutter

Flutter is a valid choice, but it loses here because:

- the team will move slower unless it is already Flutter-native
- it introduces a second frontend ecosystem and language (`Dart`)
- React/TypeScript contracts and shared product logic become less reusable
- it does not deliver a meaningful speed advantage over Expo for this product shape

### 5.3 Why Not Lynx

Lynx is promising, but for this product it adds ecosystem risk:

- younger ecosystem
- more likely native bridging work for camera / media / push edge cases
- fewer battle-tested examples for production short-video apps

That is the wrong risk profile when speed-to-market is the top priority.

### 5.4 Why Not Fully Native

Native is the highest ceiling, but the wrong opening move:

- two app codebases
- duplicated camera/upload/playback logic
- doubled QA surface
- slower first public release

We should only pay this cost if we later discover a hard product requirement that Expo/RN cannot meet.

## 6. Architecture Principles

1. Outsource commodity complexity.
   Video ingestion/transcoding is a solved problem; do not build it ourselves for MVP.
2. Keep the client thin.
   The client should present the experience, not own the business rules.
3. Server decides the feed.
   Randomness, eligibility, rate limits, moderation visibility, and experiments belong on the backend.
4. Optimize for perceived speed.
   Preload aggressively where it matters; avoid hidden background complexity where it does not.
5. Make every boundary typed.
   Shared contracts reduce mobile/backend drift.
6. Build for safe iteration.
   Use feature flags, kill switches, runtime config, and OTA updates for low-risk UI fixes.

## 7. High-Level System Overview

```mermaid
flowchart LR
  A["Mobile App (Expo / React Native)"] --> B["API (Fastify)"]
  A --> C["Mux Direct Upload"]
  C --> D["Mux Processing / Playback"]
  D --> B
  B --> E["Postgres (Neon)"]
  B --> F["Redis / Queue (Upstash + BullMQ)"]
  B --> G["Expo Push Service"]
  H["Admin / Moderation (Next.js)"] --> B
  H --> E
```

Core flow:

1. Mobile app gets anonymous session and runtime config from API.
2. App requests a random playable video from API.
3. API returns a feed item with playback data for one item and metadata for the next one.
4. App preloads the next item while the current one is playing.
5. On record, app asks API for an upload grant.
6. App uploads directly to Mux.
7. Mux sends webhook to API when asset is ready.
8. API marks asset publishable and can trigger a notification if needed.

## 8. Repository Layout

Start with a simple `pnpm` workspace monorepo. Do not add Nx or Turborepo until we have a real need.

```text
apps/
  mobile/               Expo app
  api/                  Fastify API
  admin/                Next.js moderation/support app

packages/
  contracts/            shared zod schemas + DTOs
  api-client/           typed fetch client used by mobile/admin
  config/               eslint, tsconfig, env helpers
  design-tokens/        colors, spacing, typography constants

docs/
  mobile-mvp-architecture.md
```

Why not more structure on day 1:

- fewer abstractions
- faster onboarding
- easier upgrades
- smaller diff surface while the product is still moving

## 9. Mobile App Architecture

## 9.1 App Shape

Routes:

- `/` feed
- `/record` capture flow
- `/notifications`
- `/settings`
- `/permissions`
- `/upload/:id` optional recovery / progress screen

Navigation:

- `Expo Router`
- single root stack
- modal presentation for record and permission recovery flows

State model:

- `TanStack Query` for all server state
- `Zustand` only for ephemeral UI state
- `SecureStore` for session token
- `AsyncStorage` only for non-sensitive preferences and last-known lightweight state

### 9.2 Screen Responsibilities

#### Feed screen

- fetch current item and one look-ahead item
- autoplay only the visible item
- preload next item
- show zero or near-zero layout shifting
- report impressions and playback milestones asynchronously

#### Record screen

- request camera + microphone permission
- preview front camera by default
- allow flip camera
- fixed recording duration and bitrate
- circular preview mask in UI only
- store local temp file until upload success/failure is resolved

#### Notifications screen

- inbox list
- read/unread state
- deep links back into the relevant video or action

#### Settings screen

- support contact
- version/build info
- privacy / rules / community guidelines
- debug tools hidden behind internal gesture in non-production

## 9.3 Data Flow Rules

- no feature should talk to raw `fetch` directly; use typed API client
- all request/response payloads validated with `Zod`
- optimistic UI only for low-risk states like read/unread notifications
- publishing/upload status is server authoritative
- all mutations include idempotency keys

## 10. Video UX Architecture

This is the most important part of the system.

## 10.1 Product Rule

The asset is stored as a normal rectangular vertical video.  
The "circle" is presentation only.

Do not try to store circular media files.

That keeps:

- encoding simple
- CDN playback standard
- moderation easier
- analytics easier
- future web/admin reuse easy

## 10.2 Recording Rules

For MVP:

- portrait capture
- max duration controlled by backend config
- default max duration: `15s`
- target capture resolution: `720x1280`
- target bitrate: conservative, tuned for fast upload over unstable mobile networks
- front camera default
- audio enabled

Why `720p` first:

- faster upload
- faster processing
- lower battery cost
- lower data cost
- still good enough for this product format

Do not do on-device FFmpeg processing in v1.

Reason:

- slower UX
- more bugs
- more battery drain
- more device-specific failures

## 10.3 Upload Rules

Primary path:

1. mobile asks API for direct upload grant
2. API creates Mux direct upload
3. mobile uploads file directly to Mux
4. mobile tells API upload was attempted
5. API waits for Mux webhook to confirm asset creation / ready state

Why direct upload:

- media never passes through our API servers
- lower infra cost
- fewer timeout problems
- easier horizontal scale
- avoids paying to proxy large uploads through our own infra

## 10.4 Playback Rules

Playback format:

- default: adaptive streaming from Mux
- feed should rely on `preloading`, not on large persistent cache assumptions

Important implementation note:

- `expo-video` supports preloading and caching
- but iOS caching support does not work for HLS sources

Therefore:

- prioritize fast preload of the next item
- keep only one active player
- keep at most one preloaded next item in memory
- do not attempt to keep a large offline feed cache
- do not generate or store extra downloadable MP4 variants in MVP unless a screen explicitly needs them

## 10.5 Feed Performance Rules

Hard rules:

- only one visible playing video at a time
- only one next video preloaded
- no hidden autoplay videos
- no expensive overlays on every frame
- no heavy shadows/blur over video surface in scroll path
- no nested virtualization
- no frequent state churn from playback progress to React UI

Implementation detail:

- render feed as vertically paged single-item experience
- keep each item layout fixed-height and stable
- update timer/progress at a controlled interval
- isolate playback state from broad app re-renders

## 10.6 Target Performance Budget

Target launch quality on mid-range devices:

- app cold start to interactive: `< 2.5s`
- feed first item visible with poster/surface ready: `< 1.0s` after home open on warm session
- swipe to next item playback start: `< 250ms p50`, `< 500ms p95` on healthy network
- crash-free sessions: `> 99.8%`
- ANR / hard-freeze rate: as close to zero as possible

These are not marketing numbers. They are the release bar.

## 10.7 Content Cost Architecture

This section is mandatory.  
If we ignore it, hosting costs will grow faster than product signal.

### 10.7.1 The Core Rule

Pay for as few video minutes as possible, for as little time as possible, in as few copies as possible.

That means:

- short clips
- one canonical asset
- no duplicate archives by default
- aggressive cleanup of failed and low-value content
- server-controlled retention

### 10.7.2 Cost Levers We Control

The biggest cost levers are:

1. clip duration
2. stored minutes
3. delivered minutes
4. number of duplicate renditions/copies
5. retention policy

The least important lever is raw file size alone.

For hosted video platforms, duration drives billing more directly than bytes.

### 10.7.3 Storage Rules

Rules for MVP:

- store exactly one canonical hosted video asset
- do not keep a second master copy in R2/S3 "just in case"
- do not enable downloadable masters by default
- do not enable extra static MP4 renditions by default
- use Mux-generated posters/thumbnails on demand instead of storing our own copies unless profiling proves we need it
- delete mobile temp files immediately after upload finishes or definitively fails

Why:

- duplicate storage is the easiest way to double cost without doubling product value
- master downloads and extra renditions can also interfere with cold-storage savings

### 10.7.4 Retention Policy

Recommended default retention policy for launch:

- `upload_intent` created but never used: expire within `1h`
- upload started but not completed: cleanup within `24h`
- upload completed but processing failed: delete media + metadata within `24h`
- asset ready but never made feed-eligible: delete within `7d`
- feed-eligible asset with `0 plays` after `30d`: delete
- asset with no views for `90d`: keep only if explicitly pinned, otherwise delete or archive by policy
- hidden / moderated / banned content: delete quickly unless legal hold requires retention

This policy must be server-driven via runtime config and admin override.

Do not hardcode "store forever".

### 10.7.5 Recommended Content Lifecycle

Use three logical states:

- `hot`: recently uploaded or recently viewed; fully eligible
- `cold`: still retained, but infrequently viewed; rely on provider cold-storage discount
- `delete-candidate`: low-value content past retention window

The product should bias toward ephemerality.

This app is closer to a random short-video stream than to an archive product.  
Storage policy should reflect that.

### 10.7.6 Feed-Aware Cost Control

The feed service should actively reduce wasted storage:

- do not keep every clip eligible forever
- rank by freshness, quality, moderation status, and minimal engagement threshold
- demote stale clips before they become permanent dead weight
- keep "seed inventory" healthy, not infinite

Operational rule:

- metadata can live longer than media binaries
- if a clip ages out, keep lightweight metadata and analytics aggregates, not the playable asset

### 10.7.7 Analytics Retention

Content products generate lots of event noise.  
Do not store infinite raw telemetry.

Rules:

- keep raw playback events for `14-30d`
- aggregate to daily/hourly rollups
- keep aggregates long-term
- sample high-volume low-value events if needed
- never log per-frame or per-second client telemetry in production

### 10.7.8 Log and Crash Retention

- app/server logs: short retention
- structured error events: longer retention
- media upload debug payloads: redact and expire quickly

Reason:

- logs become a silent storage bill if left unconstrained

### 10.7.9 Budget Guardrails

Set alerts from day 1:

- stored minutes threshold
- delivered minutes threshold
- daily upload count threshold
- failed upload spike threshold
- cost threshold at `50%`, `75%`, `90%` of planned monthly budget

The API admin panel should show:

- current stored minutes
- current delivered minutes
- average clip duration
- top cost drivers
- stale content awaiting deletion

### 10.7.10 Rough Cost Model

As of **2026-04-09**, official self-serve pricing suggests:

- `Mux 720p basic storage`: from `$0.0024` per minute per month
- `Mux 720p basic delivery`: first `100,000` delivered minutes free, then from `$0.0008` per minute
- `Cloudflare Stream storage`: `$0.005` per minute per month
- `Cloudflare Stream delivery`: `$0.001` per minute

Illustrative example for this product shape:

- `100,000` clips
- average length `15s`
- total stored minutes: `25,000`

Approximate monthly video storage:

- Mux: about `$60/mo` before any cold-storage discounts
- Cloudflare Stream: about `$125/mo`

Illustrative delivery example:

- `1,000,000` views
- average watch time `8s`
- total delivered minutes: about `133,333`

Approximate monthly delivery:

- Mux: first `100,000` free, remaining `33,333` billed => about `$26.67`
- Cloudflare Stream: `133,333 / 1,000 * $1` => about `$133.33`

These examples are not a final bill forecast.  
They exist to show why retention and duration control matter more than chasing the cheapest-looking vendor too early.

### 10.7.11 Future Archive Option

If the business later needs longer archival retention without keeping every video hot/playable:

- archive only selected originals or exports to `Cloudflare R2`
- keep R2 for cold archive, not as the default source of truth for active playback

Do not add R2 on day 1 for primary video storage.

Reason:

- it adds another system
- it does not remove the need for transcoding/playback infrastructure
- it invites accidental double storage

## 11. Backend Architecture

## 11.1 Why Fastify

Fastify is the right API server for this product because it is:

- fast
- plugin-oriented
- TypeScript-friendly
- straightforward to keep small and predictable

We do not need NestJS complexity for MVP.

## 11.2 Service Boundaries

Keep one deployable API service for MVP:

- `apps/api`

Inside that service, separate modules by domain:

- `session`
- `config`
- `feed`
- `uploads`
- `videos`
- `notifications`
- `reports`
- `moderation`
- `analytics`

Do not split into microservices at launch.

## 11.3 Data Storage

### Postgres

Use Postgres for:

- sessions
- videos metadata
- feed eligibility state
- notifications
- moderation reports
- basic analytics events / aggregates

Cost rule:

- partition or roll large event tables
- prune raw high-volume telemetry aggressively
- keep aggregates, not endless raw rows

### Redis

Use Redis for:

- queue backing for BullMQ
- idempotency keys
- short-lived rate limits
- webhook dedupe
- hot config cache if needed

## 11.4 Background Jobs

Use BullMQ only for jobs that genuinely need retry semantics:

- asset readiness post-processing
- push fan-out
- analytics aggregation
- stale upload cleanup
- moderation enrichment

Do not queue every trivial write.

## 12. Domain Model

Minimum backend entities:

| Entity | Purpose |
| --- | --- |
| `device_session` | anonymous mobile identity tied to install/device |
| `user_profile` | future-proof shell if auth is added later |
| `upload_intent` | record of requested upload and its lifecycle |
| `video_asset` | canonical playable media item |
| `video_visibility` | feed eligibility, moderation, publish state |
| `feed_impression` | feed exposure event |
| `playback_event` | play/start/finish/skip milestones |
| `notification` | inbox/push notifications |
| `report` | user report / abuse signal |
| `runtime_config` | server-driven config values |

States for `video_asset`:

- `created`
- `uploading`
- `processing`
- `ready`
- `failed`
- `hidden`
- `deleted`

## 13. API Design

Use versioned REST.

Reason:

- easier to debug in mobile clients
- easier to inspect with logs
- fewer moving pieces than GraphQL/tRPC
- better fit for CDN, webhooks, and admin tools

Base path:

- `/v1`

Core endpoints:

- `POST /v1/session/anonymous`
- `GET /v1/config`
- `GET /v1/feed/next`
- `POST /v1/uploads`
- `GET /v1/uploads/:id`
- `POST /v1/uploads/:id/client-complete`
- `POST /v1/webhooks/mux`
- `GET /v1/notifications`
- `POST /v1/notifications/:id/read`
- `POST /v1/push-tokens`
- `POST /v1/reports`
- `GET /health`

Rules:

- every write mutation accepts `Idempotency-Key`
- every response returns stable machine-readable error codes
- backend owns feed randomness and filtering
- app never talks directly to the database or admin endpoints

## 14. Runtime Config

The app should not hardcode product behavior that we expect to tune after launch.

Runtime config should include:

- max recording duration
- max upload size
- feed batch size
- prefetch depth
- feature flags
- moderation / report reason list
- maintenance banner text
- minimum app version
- remote kill switches

This allows us to respond quickly without a full app store release for every minor adjustment.

## 15. Notifications Architecture

Use Expo Notifications for MVP.

Flow:

1. app requests permission
2. app gets `ExpoPushToken`
3. app registers token with API
4. API stores token against session
5. API sends push through Expo Push Service

Why this first:

- fastest to ship
- easiest operational model
- enough for reminders and simple inbox events

Future upgrade path:

- if we need provider-specific behavior, move to direct `FCM/APNs`
- `expo-notifications` does not block that migration

## 16. Moderation Architecture

This is required before public launch.

MVP moderation capabilities:

- hide / unhide video
- delete video
- mark upload failed / unsafe
- review latest reports
- inspect uploader session history
- ban device session temporarily or permanently

Initial moderation mode:

- manual moderation first
- no ML moderation dependency for launch

Reason:

- manual moderation is slower but far more reliable than hasty automated moderation
- ML can be layered in after we understand abuse patterns

## 17. Analytics and Observability

Minimum instrumentation:

- app install / first launch
- permission granted / denied
- feed item requested
- feed item visible
- playback started
- playback completed
- recording started
- recording completed
- upload started
- upload failed
- upload ready
- notification opened
- report submitted

Operational telemetry:

- API latency
- upload failure rate
- webhook processing failures
- video ready latency
- feed empty rate
- push send failure rate
- crash-free sessions

Use `Sentry` from day 1.

Reason:

- bugs in media apps hide in device-specific paths
- crash reports without stack traces waste launch time

## 18. Reliability Rules

To keep bug count low:

1. Use shared runtime-validated contracts.
2. Keep side effects inside narrow service modules.
3. Avoid speculative abstractions.
4. Make uploads idempotent.
5. Verify all webhooks with signatures.
6. Design every background job to be replay-safe.
7. Prefer additive schema changes.
8. Keep feature flags server-driven.

## 19. Security / Privacy

MVP rules:

- no backend secrets in the mobile app
- short-lived signed upload URLs
- session token stored in `SecureStore`
- webhook signature verification required
- rate limit all session creation, feed, upload grant, and report endpoints
- redact PII from logs
- delete hidden/deleted assets by policy, not manually "someday"

Privacy posture for launch:

- anonymous by default
- collect minimum identity needed for abuse control and notifications
- explicit consent for notifications

## 20. Testing Strategy

Testing should focus on the failure-prone paths, not vanity coverage.

### 20.1 Mobile

- unit tests for pure functions and state transitions
- component tests for permission, record, feed, and upload UI states
- Maestro smoke flows on real builds:
  - open app
  - get anonymous session
  - watch first video
  - swipe to next video
  - record short video
  - upload successfully
  - open notification

### 20.2 Backend

- contract tests for every public endpoint
- webhook verification tests
- upload lifecycle tests
- feed selection tests
- idempotency tests

### 20.3 Manual QA Matrix

Before every beta / production push:

- one recent iPhone
- one older iPhone still supported
- one flagship Android
- one mid-range Android
- weak network test
- airplane-mode / resume test

## 21. Release Strategy

Use:

- `EAS Build` for internal preview builds
- `EAS Submit` for TestFlight / Play internal testing / production delivery
- `EAS Update` only for JS-safe fixes after QA

Release lanes:

- `preview`
- `beta`
- `production`

Rules for OTA updates:

- never use OTA to paper over native dependency mismatches
- do not ship schema-breaking backend changes without compatibility window
- pair runtime versioning with backend compatibility checks

## 22. Suggested Delivery Phases

## Phase 0: foundation

- repo scaffolding
- Expo app shell
- Fastify API shell
- Postgres schema bootstrap
- Mux integration
- EAS + Railway setup
- Sentry

## Phase 1: read path first

- anonymous session
- runtime config
- feed endpoint
- feed screen
- video playback
- swipe performance tuning

## Phase 2: record and publish

- camera permission flow
- recording UI
- direct upload
- asset ready webhook path
- upload recovery states

## Phase 3: notifications + moderation

- Expo push token registration
- notification inbox
- admin moderation UI
- reporting flow

## Phase 4: hardening before public launch

- smoke E2E
- crash and performance review
- API and upload retry hardening
- App Store / Play readiness

## 23. Decisions Explicitly Deferred

Do not decide these until the product proves demand:

- account system beyond anonymous session
- comments
- social graph
- creator profiles
- on-device editing
- live video
- self-hosted transcoding
- full native rewrite

## 24. Revisit Triggers

Revisit the stack only if one of these becomes true:

1. Expo/RN cannot hit swipe/playback targets on real devices.
2. Upload reliability in Expo JS path is materially worse than expected.
3. We need background-resumable uploads that JS-only path cannot deliver well.
4. We need custom camera or media pipeline behavior not reachable through Expo modules.

If that happens, the first escalation is:

- keep the app in Expo/React Native
- add a custom native module for the specific bottleneck

Do not jump straight to a full native rewrite.

## 25. Final Recommendation

Build the MVP as:

- `Expo / React Native` mobile app
- `Fastify + Postgres` backend
- `Mux` video infrastructure
- `Expo Notifications` push
- `Next.js` moderation panel

With these non-negotiable cost controls:

- `15s` default max clip duration
- `720p` capture target
- `basic` Mux quality
- no duplicate archive storage by default
- no extra static MP4 renditions by default
- retention-based deletion from day 1
- budget alerts and storage dashboards from day 1

This is the fastest route to a launchable product with:

- one mobile codebase
- strong UX potential
- low operational complexity
- enough headroom to improve later without rewriting the whole system

## 26. Sources

Primary references used for this decision:

- Expo SDK 55: https://expo.dev/changelog/sdk-55
- Expo Router introduction: https://docs.expo.dev/router/introduction/
- Expo Router recommendation for Expo projects: https://docs.expo.dev/develop/dynamic-routes/
- EAS Build: https://docs.expo.dev/build/introduction/
- Expo Camera: https://docs.expo.dev/versions/latest/sdk/camera/
- Expo Video: https://docs.expo.dev/versions/latest/sdk/video
- Expo notifications setup: https://docs.expo.dev/push-notifications/push-notifications-setup
- Expo notifications API: https://docs.expo.dev/versions/latest/sdk/notifications
- Mux pricing: https://www.mux.com/docs/pricing/video
- Mux direct uploads: https://www.mux.com/docs/guides/upload-files-directly
- Mux React Native video uploads: https://www.mux.com/docs/frameworks/react-native-uploading-videos
- Mux direct upload API: https://www.mux.com/docs/api-reference/video/direct-uploads
- Cloudflare Stream pricing: https://developers.cloudflare.com/stream/pricing/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Upstash + BullMQ: https://upstash.com/docs/redis/integrations/bullmq
- BullMQ overview: https://docs.bullmq.io/
- Drizzle get started: https://orm.drizzle.team/docs/get-started
- Railway docs: https://docs.railway.com/
