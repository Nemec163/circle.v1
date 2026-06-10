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
- `react-native-reanimated`
- `TanStack Query`
- `Zustand`
- `expo-camera`
- `expo-video`
- `expo-haptics`
- `expo-notifications`
- `expo-secure-store`
- `expo-apple-authentication`
- `expo-crypto`
- `expo-file-system`
- `@react-native-google-signin/google-signin`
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
- `Redis-compatible queue/cache store`

Queue and cache decision:

- `BullMQ` needs stable Redis client protocol support with persistent TCP behavior
- MVP default: use a TCP-native managed `Redis` or `Valkey` deployment for BullMQ and hot-path queue work
- `Upstash Redis` remains valid for rate limits, cache, and even BullMQ only if fixed-plan TCP behavior and monthly command cost are verified in staging first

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
- `GitHub Actions`
- `Railway` for API and worker deployment
- `Railway` for admin deployment as a separate service by default
- `Single-VPS Docker Compose` as a dev-only remote surface for internal debugging and demos
- `Neon` for Postgres
- `Sentry` for crash/error tracking
- `Cloudflare` or equivalent edge/WAF layer for public launch

Geographic baseline:

- MVP defaults to one primary US region, target: `US East`
- keep API, Postgres, Redis, and edge origin in the same primary region to avoid self-inflicted cross-region latency
- revisit multi-region or EU-primary deployment only after real demand signals such as `>10k DAU` or material non-US traffic share

### 4.5 Minimal Admin / Moderation

- `Next.js`
- `TypeScript`
- `shadcn/ui`

Admin access rules:

- admin must sit behind real authentication from day 1
- prefer `Google Workspace` OAuth or equivalent managed IdP with enforced 2FA
- support at least `moderator` and `admin` roles
- log moderation actions with actor, timestamp, and target entity
- use separate auth middleware and session handling for admin routes
- restrict sign-in to an allowlisted domain or explicit user allowlist
- keep admin sessions short-lived, target max: `8h`
- protect browser-based admin actions with CSRF defenses
- rate limit high-risk admin actions such as delete, hide, and ban
- keep audit logs append-only and difficult to tamper with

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
  B --> F["Redis / Queue (BullMQ + Redis/Valkey)"]
  B --> G["Expo Push Service"]
  I["Worker (BullMQ)"] --> F
  I --> B
  I --> G
  H["Admin / Moderation (Next.js)"] --> B
  H --> E
```

Core flow:

1. Mobile app completes the required onboarding gate.
2. User signs in with Apple, Google, or email/password; the API issues an opaque bearer session token only after successful authentication.
3. App loads runtime config and requests a random playable video from API.
4. API returns a feed item with playback data for one item and metadata for the next one.
5. App preloads the next item while the current one is playing.
6. On record, app asks API for an upload grant.
7. App uploads directly to Mux.
8. Mux sends webhook to API when asset is ready.
9. API marks asset publishable and can trigger a notification if needed.

Operational hardening for this flow:

- Postgres remains the source of truth for asset state and feed eligibility
- Redis holds small hot feed pools so `/v1/feed` and `/v1/feed/next` are not forced to re-score the full corpus on every client request
- upload state is recoverable from server truth if the app is killed mid-upload
- analytics are ingested in batches, not one HTTP request per event

### 7.1 Seed Content and Empty State Strategy

This product cannot launch into an empty feed.

- before the first external tester, seed at least `30-50` clips into the inventory
- founders or the internal team own the first seed batch; do not treat this as a community problem to solve itself
- seed clips may be uploaded through the same mobile flow or a small admin-assisted import path, but they must exercise the real playback and moderation pipeline
- do not invite broader beta cohorts until the feed has enough inventory to avoid immediate obvious repetition
- if playable inventory drops below a healthy threshold, the feed must show an honest empty-state UX with retry and create CTA, not pretend randomness from the same few clips forever

## 8. Repository Layout

Start with a simple `pnpm` workspace monorepo. Do not add Nx or Turborepo until we have a real need.

```text
apps/
  mobile/               Expo app
  api/                  Fastify API
  worker/               BullMQ/background job runner
  admin/                Next.js moderation/support app

packages/
  contracts/            shared zod schemas + DTOs
  api-client/           typed fetch client used by mobile/admin
  config/               eslint, tsconfig, env helpers
  design-tokens/        colors, spacing, typography constants

docs/
  mobile-mvp-architecture.md
  design/
    mobile-mvp-ui.md
    stitch/
```

Why not more structure on day 1:

- fewer abstractions
- faster onboarding
- easier upgrades
- smaller diff surface while the product is still moving

Contract tooling strategy:

- `packages/contracts` is the single source of truth for request/response schemas using hand-authored `Zod`
- `packages/api-client` is a thin typed client over those shared contracts; do not maintain duplicate DTO definitions in mobile and API
- `packages/design-tokens` mirrors the checked-in Stitch exports so mobile and admin do not fork the monochrome visual system in code
- CI must fail if `apps/mobile` or `apps/api` drift away from the shared contracts package

## 9. Mobile App Architecture

### 9.1 App Shape

Routes:

- `/` feed
- `/search` MVP-safe local discovery surface
- `/record` capture flow
- `/notifications`
- `/profile`
- `/auth` required sign-in and account recovery surface
- `/onboarding` required first-run tour before auth/app access
- `/uploads` session-scoped upload list
- `/settings` settings detail pushed from profile
- `/permissions`
- `/upload/[id]` optional recovery / progress screen (`Expo Router` file route)

Navigation:

- `Expo Router`
- single root stack
- modal presentation for record and permission recovery flows
- Mobile 2026 bottom tabs map to `/`, `/search`, `/record`, `/notifications`, and `/profile`
- `Settings` stays a pushed detail route, not a bottom-tab destination
- `/onboarding` and `/auth` are explicit launch blockers before the tab shell

State model:

- `TanStack Query` for all server state
- `Zustand` only for ephemeral UI state
- `SecureStore` for session token
- `AsyncStorage` only for non-sensitive preferences and last-known lightweight state

### 9.1.1 Visual System Source of Truth

The current mobile MVP visual system is the Mobile 2026 direction promoted from `mobile_2026/`, with the earlier Stitch `Circle — Monochrome` system retained as the base palette/history.

Repo-local implementation sources:

- `docs/design/mobile-mvp-ui.md`
- `mobile_2026/`
- `mobile_2026/tokens.css`
- `docs/design/stitch/system/circle-monochrome.tokens.json` as a historical/base-monochrome reference
- `docs/design/stitch/manifest.json` as a historical Stitch export index
- `packages/design-tokens` mirrors the promoted Mobile 2026 design values for app/admin consumption

Binding design rules for MVP:

- monochrome UI by default; media content provides the main color
- no accent-color system for standard UI controls
- circular media framing is the signature visual constraint
- Mobile 2026 tab navigation stays icon-first with a dominant center record action
- humane copy only; never expose internal processing jargon directly in UI
- search remains local/MVP-safe unless a real backend search API is explicitly introduced
- onboarding is required before sign-in; sign-in is required before feed access
- AI/filter controls are local metadata/preview affordances unless media-processing support is added

If design direction changes, update the promoted prototype or Stitch exports and the repo docs in the same change.

### 9.2 Session Token Requirements

Authenticated app sessions need production-grade token rules.

- session tokens must be cryptographically random opaque secrets with at least `256 bits` of entropy
- generate tokens with a CSPRNG such as `crypto.randomBytes(32)`
- use opaque bearer tokens for app sessions, not JWTs
- store only a `SHA-256` token hash server-side; never persist the plaintext token in the database
- send tokens only via `Authorization: Bearer <token>` headers
- never place session tokens in query params, deep links, logs, analytics payloads, or push payloads
- keep token lifetime finite with a server-side security config; public-launch default max lifetime: `90d`
- rotate token on session recreation and invalidate immediately on `DELETE /v1/session`
- compare token hashes in constant time and rate limit invalid-token bursts

### 9.3 Screen Responsibilities

#### Feed screen

- fetch current item and one look-ahead item
- autoplay only the visible item
- preload next item
- show zero or near-zero layout shifting
- report impressions and playback milestones asynchronously
- measure `time_to_first_frame`, `rebuffer_rate`, and swipe-to-play latency
- use skeleton/shimmer placeholders instead of blocking spinners
- on no network, show last-known poster or shell state with retry CTA instead of a blank feed
- when inventory is genuinely empty, show a clear empty state with "record the first circle" or retry CTA instead of a broken-looking blank surface

#### Record screen

- request camera + microphone permission
- preview front camera by default
- allow flip camera
- fixed recording duration and bitrate
- circular preview mask in UI only
- store local temp file until upload success/failure is resolved
- trigger lightweight haptics on record start/stop and successful upload
- allow local draft capture when offline, then retry upload when the app returns to foreground with connectivity

#### Upload status screen

- show upload progress and transport failures
- show processing state after upload completes but before the asset is ready
- show moderation state explicitly: `Uploading`, `Processing`, `Under review`, `Published`, or `Rejected`
- support retry or recovery actions when upload or processing fails
- let the uploader see their own newly created video state immediately, even while it is still shadowed from public feed visibility

#### My uploads screen

- list recent uploads for the current session
- show latest known state for each upload so the user can return hours later and still understand what happened
- link back into the detailed `/upload/[id]` status screen
- this can stay intentionally simple for MVP; it is a recovery and reassurance surface, not a creator dashboard

#### Permissions screen

- explain why camera and microphone access are needed before requesting them
- request camera/mic only when the user enters creation intent, not on first app open
- request notifications after the user has seen value, for example after upload completion or inbox use
- if permission is denied, provide a recovery path to system settings instead of a dead end

#### Notifications screen

- inbox list
- read/unread state
- deep links back into the relevant video or action
- use lightweight skeleton states while loading

#### Search screen

- exists to support the Mobile 2026 five-tab shell
- for MVP, search is local over current feed and session upload data only
- do not imply people search, global discovery, ranking, or follow graph behavior without backend/API support
- route links must resolve to existing MVP surfaces such as feed, uploads, or upload detail

#### Profile screen

- acts as the right-tab landing surface for the MVP
- shows lightweight session-owned stats/history only; do not turn this into a social graph surface in v1
- sign-in is mandatory before this screen is reachable; profile only manages linked providers/recovery methods afterward
- when auth is enabled, use official `Sign in with Apple` / `Continue with Google` controls on the profile/auth surface rather than inventing custom provider branding
- local email/password auth belongs in the same monochrome sign-in/recovery flow as a compact fallback
- links to uploads, notifications, and settings so the right-tab information architecture matches the Stitch MVP screens
- keeps support/privacy/legal entry points one tap away through the settings drill-in

#### Auth screen

- required route after onboarding and before app access
- creates or opens a user-backed Circle profile with Apple, Google, or email/password
- handles web/device provider availability honestly

#### Onboarding screen

- required first-run tour based on the promoted `mobile_2026/` reference
- completion is stored locally; sign-in follows immediately when no valid token exists
- copy must match implemented MVP behavior and avoid unsupported social graph or AI-processing claims

#### Settings screen

- entered from the profile screen, not from a separate bottom-tab destination
- support contact
- support channel must be concrete, default: monitored email address with documented response ownership
- version/build info
- privacy policy
- terms of service
- privacy / rules / community guidelines
- sign out / delete my data
- debug tools hidden behind internal gesture in non-production

### 9.4 Data Flow Rules

- no feature should talk to raw `fetch` directly; use typed API client
- all request/response payloads validated with `Zod`
- optimistic UI only for low-risk states like read/unread notifications
- publishing/upload status is server authoritative
- all mutations include idempotency keys

### 9.5 Degraded Mode and Native Feel

- use `react-native-reanimated` for feed transitions and gesture-adjacent motion on the hot path; do not drive critical swipe animations from ad hoc JS timers
- use `expo-haptics` sparingly for record start/stop, destructive moderation confirmations, and upload success
- if the feed cannot refresh, render a graceful offline state with cached shell data and an explicit retry action
- bundle conservative default config values in the app binary so first-launch-offline can render a safe shell and record constraints UI even before remote config arrives
- do not promise background-resumable uploads until they are validated on real devices; foreground resume/retry is the MVP-safe default
- implement the circular recording treatment as an overlay or mask layer, not by clipping the live camera preview surface in a way that risks jank

### 9.6 Accessibility and Error Containment

- every interactive control must ship with `accessibilityLabel`, `accessibilityRole`, and deterministic focus behavior
- the feed needs a non-gesture-only path for moving to the next item when VoiceOver or TalkBack is active
- respect reduced-motion preferences by toning down non-essential animations and haptics
- captions are deferred as a product feature, but the architecture must not block later timed-text support
- use route-level and player-level error boundaries so a broken video surface does not crash the whole app

### 9.7 Minimal Onboarding Flow

- first app open must show the short Mobile 2026 onboarding, then the required sign-in surface
- keep onboarding lightweight: no multi-screen preference capture, contacts import, or social graph prompts
- ask for camera and microphone only when the user explicitly tries to record
- ask for notifications only after a clear value moment such as "we can tell you when your video is live"
- if the user denies permissions, the app still needs a usable read path plus a clear recovery route

## 10. Video UX Architecture

This is the most important part of the system.

### 10.1 Product Rule

The asset is stored as a normal rectangular vertical video.  
The "circle" is presentation only.

Do not try to store circular media files.

That keeps:

- encoding simple
- CDN playback standard
- moderation easier
- analytics easier
- future web/admin reuse easy

### 10.2 Recording Rules

For MVP:

- portrait capture
- max duration controlled by backend config
- default max duration: `15s`
- record by press-and-hold; release saves the draft
- no duration selector or countdown control in the MVP recording surface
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

### 10.3 Upload Rules

Primary path:

1. mobile asks API for direct upload grant
2. API creates Mux direct upload
3. mobile uploads file directly to Mux
4. mobile tells API upload was attempted
5. API waits for Mux webhook to confirm asset creation / ready state

Recovery path:

1. mobile persists `upload_intent_id` and local file URI until the server marks the upload `ready`, `failed`, or `expired`
2. if the direct upload path is resumable, persist the resumable upload URL alongside the intent and attempt resume before creating a new intent
3. on app resume / relaunch, mobile calls `GET /v1/uploads/:id`
4. if Mux already completed processing, server truth wins and the local temp file can be deleted
5. if upload is still incomplete but intent is valid, app can resume or restart cleanly with a new intent
6. a background cleanup job expires abandoned intents and orphaned temp files by policy

Grant rules:

- each upload grant must be short-lived and single-purpose
- set direct-upload expiry aggressively, default target: `5 minutes`
- constrain upload settings to the MVP envelope such as `720p` output tier and no paid extras by default
- enforce per-session upload quotas before issuing a new grant

Why direct upload:

- media never passes through our API servers
- lower infra cost
- fewer timeout problems
- easier horizontal scale
- avoids paying to proxy large uploads through our own infra

### 10.4 Playback Rules

Playback format:

- default: adaptive streaming from Mux
- feed should rely on `preloading`, not on large persistent cache assumptions

Important implementation note:

- `expo-video` supports preloading and caching
- but iOS caching support does not work for HLS sources

Therefore:

- prioritize fast preload of the next item
- render a poster immediately while video startup is resolving
- keep only one active player
- keep at most one preloaded next item in memory
- do not attempt to keep a large offline feed cache
- validate one low-cost progressive MP4 fallback path in staging before public launch because iOS HLS cache behavior is limited
- keep progressive MP4 fallback behind a feature flag for iOS cohorts or incident response; do not assume it replaces HLS globally
- default trigger for enabling iOS fallback on a cohort: staging misses target or rolling production metrics exceed safe bounds, for example `TTFF p50 > 500ms` or `rebuffer > 3%` on healthy network
- if Mux playback is degraded, the app should fall back to poster-first UI plus a temporary-unavailable state instead of blank or crashing playback surfaces

### 10.5 Feed Performance Rules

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
- prefer `react-native-pager-view` or an equally native paging primitive over ad hoc `ScrollView` paging
- keep each item layout fixed-height and stable
- update timer/progress at a controlled interval
- isolate playback state from broad app re-renders

### 10.6 Target Performance Budget

Target launch quality on mid-range devices:

- app cold start to interactive: `< 2.5s`
- feed first item visible with poster/surface ready: `< 1.0s` after home open on warm session
- time to first frame after item becomes active: `< 400ms p50`, `< 900ms p95`
- swipe to next item playback start: `< 250ms p50 Android`, `< 350ms p50 iOS`, `< 500ms p95` on healthy network
- rebuffer rate on feed sessions: `< 2%`
- crash-free sessions: `> 99.8%`
- ANR / hard-freeze rate: as close to zero as possible

These are not marketing numbers. They are the release bar.

### 10.7 Content Cost Architecture

This section is mandatory.  
If we ignore it, hosting costs will grow faster than product signal.

#### 10.7.1 The Core Rule

Pay for as few video minutes as possible, for as little time as possible, in as few copies as possible.

That means:

- short clips
- one canonical asset
- no duplicate archives by default
- aggressive cleanup of failed and low-value content
- server-controlled retention

#### 10.7.2 Cost Levers We Control

The biggest cost levers are:

1. clip duration
2. stored minutes
3. delivered minutes
4. number of duplicate renditions/copies
5. retention policy

The least important lever is raw file size alone.

For hosted video platforms, duration drives billing more directly than bytes.

#### 10.7.3 Storage Rules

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

#### 10.7.4 Retention Policy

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

#### 10.7.5 Recommended Content Lifecycle

Use three logical states:

- `hot`: recently uploaded or recently viewed; fully eligible
- `cold`: still retained, but infrequently viewed; rely on provider cold-storage discount
- `delete-candidate`: low-value content past retention window

The product should bias toward ephemerality.

This app is closer to a random short-video stream than to an archive product.  
Storage policy should reflect that.

#### 10.7.6 Feed-Aware Cost Control

The feed service should actively reduce wasted storage:

- do not keep every clip eligible forever
- rank by freshness, quality, moderation status, and minimal engagement threshold
- demote stale clips before they become permanent dead weight
- keep "seed inventory" healthy, not infinite

Operational rule:

- metadata can live longer than media binaries
- if a clip ages out, keep lightweight metadata and analytics aggregates, not the playable asset

#### 10.7.7 Analytics Retention

Content products generate lots of event noise.  
Do not store infinite raw telemetry.

Rules:

- keep raw playback events for `14-30d`
- aggregate to daily/hourly rollups
- keep aggregates long-term
- sample high-volume low-value events if needed
- never log per-frame or per-second client telemetry in production

#### 10.7.8 Log and Crash Retention

- app/server logs: short retention
- structured error events: longer retention
- media upload debug payloads: redact and expire quickly

Reason:

- logs become a silent storage bill if left unconstrained

#### 10.7.9 Budget Guardrails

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

#### 10.7.10 Rough Cost Model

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

#### 10.7.11 Encoding and Growth Curve

Storage is not the full video bill.

- model encoding cost explicitly in launch planning, not just storage and delivery
- track monthly growth as a curve, not a single `100,000 clips` snapshot
- build a `3-6 month` projection with uploads/day, average duration, encoding minutes, stored minutes, delivered minutes, and deletion rate
- move retention cleanup workers into Phase 2 so storage discipline starts as soon as uploads exist, not only during launch hardening

#### 10.7.12 Future Archive Option

If the business later needs longer archival retention without keeping every video hot/playable:

- archive only selected originals or exports to `Cloudflare R2`
- keep R2 for cold archive, not as the default source of truth for active playback

Do not add R2 on day 1 for primary video storage.

Reason:

- it adds another system
- it does not remove the need for transcoding/playback infrastructure
- it invites accidental double storage

## 11. Backend Architecture

### 11.1 Why Fastify

Fastify is the right API server for this product because it is:

- fast
- plugin-oriented
- TypeScript-friendly
- straightforward to keep small and predictable

We do not need NestJS complexity for MVP.

### 11.2 Service Boundaries

Keep one deployable API service for MVP:

- `apps/api`

Inside that service, separate modules by domain:

- `session`
- `config`
- `feed`
- `uploads`
- `videos`
- `notifications`
- `moderation`

Deferred until the product has real storage and operator surfaces:

- `reports`
- `analytics`

Do not split into microservices at launch.

### 11.3 Data Storage

#### Postgres

Use Postgres for:

- sessions
- videos metadata
- feed eligibility state
- notifications
- moderation evidence and audit state
- reports and analytics only after their ingestion routes are implemented with retention rules

Cost rule:

- partition or roll large event tables
- prune raw high-volume telemetry aggressively
- keep aggregates, not endless raw rows

#### Redis

Use Redis for:

- queue backing for BullMQ
- idempotency keys
- short-lived rate limits
- webhook dedupe
- hot config cache if needed
- hot feed pools

#### Feed hot path

Postgres decides eligibility. Redis decides serving speed.

Rules:

- keep the canonical candidate set in Postgres with moderation, visibility, and freshness state
- implementation starts with one hot pool, target key: `feed_pool:default`
- keep the key shape expandable to `feed_pool:{region}:{language}:{cohort}` only when product reality needs that complexity
- keep a per-session seen-set in Redis, capped to recent history, target default: last `200` video ids
- `GET /v1/feed` should return a finite session-scoped feed list for the current client render
- `GET /v1/feed?focusUploadId=<id>` may prepend that viewer-owned ready upload, including `shadow` uploads that are self-visible only to the uploader, so the post-upload journey can land directly on the playable circle without exposing it publicly
- `GET /v1/feed/next` may remain as a compatibility/incremental path, but mobile clients should not depend on it for correctness
- feed reads should use Redis in the common path, not build the feed from scratch on every request
- exclude recently seen items from normal selection where inventory allows
- when pool depth drops below threshold, trigger async refill from Postgres-backed candidate queries
- keep a small curated fallback pool so feed empties degrade gracefully instead of returning nothing
- if Redis pool lookup misses or drains too fast, serve from a bounded Postgres fallback query and enqueue refill; do not return empty purely because the hot pool is empty
- if inventory is too small to avoid repeats completely, re-allow resurfacing only after a cooldown window instead of immediate repetition
- Redis loss can reset the seen-set; accept that in beta, but public launch should raise healthy active inventory above the seed minimum, target: `100+` playable clips
- track `feed_pool_hit_rate`, `feed_pool_depth`, and `feed_empty_rate`

This is still MVP-safe because it is one cache layer, not a ranking platform.

#### Connection and cold-start guardrails

Railway + Neon are acceptable for MVP, but only if we respect their latency profile.

Rules:

- use the pooled Neon connection string for app traffic
- cap per-instance database connections explicitly
- avoid opening a fresh database connection for every request path
- cache read-most runtime config and feed pool reads away from Postgres
- production primary API and database must not scale to zero
- if Neon cold-start latency materially hurts p95, move production to a plan/config that keeps the primary branch warm
- treat cold-start mitigation as a measured response, not a default tax; add warmers only if real p95 data justifies it
- keep `/health` lightweight and separate from deeper readiness checks

#### Horizontal scaling posture

- keep the API stateless so replicas do not need sticky sessions
- start with `1` API replica and `1` worker
- public launch baseline: `2` API replicas unless launch is explicitly limited to a private beta cohort
- add a second API replica when sustained CPU, error rate, or feed latency breaches target for a meaningful window
- add a second worker when queue lag breaches the agreed SLO
- use manual scale-up first; turn on more aggressive autoscaling only after load-test and staging evidence

#### Public edge shield

- public launch baseline includes an edge/WAF layer such as `Cloudflare` in front of Railway for DDoS protection, bot filtering, and coarse rate limiting before traffic reaches the app
- use short-TTL caching of `/v1/config` and static policy pages at the edge
- do not blindly edge-cache personalized or session-scoped `GET /v1/feed` or `GET /v1/feed/next` responses

### 11.4 Background Jobs

Use BullMQ only for jobs that genuinely need retry semantics:

- asset readiness post-processing
- push fan-out
- analytics aggregation
- stale upload cleanup
- upload reconciliation
- webhook dead-letter handling
- moderation enrichment

Do not queue every trivial write.

### 11.5 Database Migrations

Use checked-in `drizzle-kit` migrations as the only schema change path.

Rules:

- production migrations must be additive first: add columns/tables, deploy code, then clean up in a later release
- avoid same-release destructive drops or renames on live paths
- validate migrations in CI against a fresh database and a production-like snapshot before release
- use an advisory lock in the migration runner so concurrent deploys cannot race schema changes
- prefer forward fixes and feature flags over emergency down-migrations during incidents
- use `Neon` branches for preview/staging migration rehearsal

### 11.6 Backup and Disaster Recovery

Production is not launch-ready without a recovery story.

Targets:

- target `RPO < 1h`
- target `RTO < 4h`

Rules:

- enable and verify `Neon` point-in-time restore on the production database before public launch
- test one real restore in Phase 0 or early Phase 1 and record the runbook, not just the provider setting
- treat Redis as ephemeral by design: feed pools rebuild from Postgres, rate limits can reset, and replay-safe jobs must tolerate Redis loss
- keep webhook reconciliation and stalled-job recovery so queue loss does not permanently lose upload state
- accept the single-copy `Mux` media risk for MVP explicitly; if the content library becomes business-critical, revisit deferred archive/export strategy
- maintain a one-page "`everything is down`" runbook with database restore, API redeploy, webhook replay, and incident communication steps

## 12. Domain Model

Minimum backend entities:

| Entity                 | Purpose                                          |
| ---------------------- | ------------------------------------------------ |
| `device_session`       | app session + anti-abuse identity tied to install/device |
| `user_profile`         | canonical user shell once a session is claimed   |
| `auth_identity`        | provider binding for `google` / `apple` / local password sign-in |
| `auth_password_credential` | local password hash, lockout counters, and sign-in timestamps |
| `upload_intent`        | record of requested upload and its lifecycle     |
| `video_asset`          | canonical playable media item                    |
| `video_visibility`     | feed eligibility, moderation, publish state      |
| `feed_impression`      | feed exposure event                              |
| `playback_event`       | play/start/finish/skip milestones                |
| `notification`         | inbox/push notifications                         |
| `report`               | user report / abuse signal                       |
| `runtime_config`       | server-driven config values                      |
| `moderation_audit_log` | append-only admin action history                 |
| `push_token`           | notification delivery token bound to a session   |

### 12.1 Anonymous And Claimable Session Model

Anonymous sessions are real MVP auth, not placeholders.
The mobile app can create an anonymous device session before feed, upload, and notification flows. Managed identity providers and local email/password auth can later claim or replace that session without losing session-owned history.

- design ownership so session-owned records can later be re-parented to a `user_profile`
- implemented anonymous session issuance: `POST /v1/session`
- implemented claim flow shape: `POST /v1/session/claim`
- implemented local auth flow shape: `POST /v1/session/email/register` and `POST /v1/session/email/login`
- `user_profile` remains the app-owned identity shell; provider-specific linkage lives in `auth_identity`, while local password material lives in `auth_password_credential`
- bind external identities by provider subject (`provider + sub`); the local password provider uses normalized email as its provider subject
- on successful auth/link, owned entities such as videos, upload intents, notifications, and push tokens are re-parented to the user profile while retaining session provenance
- rotate the app bearer token immediately when claiming from an existing session: revoke the old `device_session`, issue a fresh one, and move active push tokens to the replacement session
- keep `user_profile_id` nullable for anonymous rows and operational backfills
- Google mobile flow: native sign-in returns an ID token; the backend verifies `iss`, `aud`, signature, and expiry before claiming
- Apple mobile flow: native sign-in returns identity token + authorization code + nonce; the backend verifies `iss`, `aud`, signature, expiry, and nonce before claiming
- local password flow: hash passwords with a versioned `scrypt` record, store only the derived hash + salt, return the same `401` for unknown email vs wrong password, and lock the credential temporarily after repeated failures
- do not treat provider refresh tokens as MVP requirements; Circle owns the long-lived session after provider identity is verified
- email verification and password reset remain separate flows; do not assume `email_verified_at` is present until an outbound verification channel exists

States for `video_asset`:

- `created`
- `uploading`
- `processing`
- `ready`
- `failed`
- `hidden`
- `deleted`

States for `video_visibility`:

- `shadow`
- `eligible`
- `hidden`
- `banned`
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

- `POST /v1/session`
- `POST /v1/session/claim`
- `POST /v1/session/email/register`
- `POST /v1/session/email/login`
- `DELETE /v1/session`
- `DELETE /v1/account`
- `GET /v1/config`
- `GET /v1/feed`
- `GET /v1/feed/next`
- `POST /v1/feed/creators/:creatorId/hide`
- `POST /v1/uploads`
- `GET /v1/uploads`
- `GET /v1/uploads/:id`
- `POST /v1/uploads/:id/client-complete`
- `POST /v1/webhooks/mux`
- `GET /v1/notifications`
- `POST /v1/notifications/:id/read`
- `POST /v1/push-tokens`
- `POST /v1/reports`
- `GET /health`

Deferred public endpoints:

- `POST /v1/analytics/events`

These stay unregistered until they have real persistence, abuse limits, retention rules, and non-placeholder admin/operator surfaces.

Rules:

- every write mutation accepts `Idempotency-Key`
- every response returns stable machine-readable error codes
- backend owns feed randomness and filtering
- analytics events are batched once the deferred analytics endpoint is implemented; no one-request-per-playback-event design
- app never talks directly to the database or admin endpoints
- session revocation/logout must be an authenticated in-app flow, not a support-only manual process
- `POST /v1/uploads/:id/client-complete` is only an optimistic client hint that upload transport likely finished; it is never the source of truth and must not be required for asset readiness
- server truth for upload completion remains the provider webhook plus later polling on `GET /v1/uploads/:id`

Transport and browser-security rules:

- enforce strict CORS with explicit admin origins only; never use wildcard browser origins on privileged routes
- preserve raw request body for webhook signature verification routes
- apply per-route body limits instead of one global permissive default
- reject unexpected content types on write endpoints
- apply security headers on API and admin surfaces, including HSTS where appropriate

## 14. Runtime Config

The app should not hardcode product behavior that we expect to tune after launch.

Runtime config should include:

- max recording duration
- max upload size
- feed batch size
- prefetch depth
- feature flags
- `uploads_enabled`
- `feed_enabled`
- `shadow_publish_mode`
- playback fallback policy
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

MVP notification taxonomy:

- `upload_update`: sent when creator-only upload state changes meaningfully, for example processing complete, under review, or failed before feed visibility
- `video_live`: sent when an upload becomes feed-visible
- `moderation_action`: sent when content is hidden, removed, or otherwise actioned
- `report_update`: optional for later if we expose report status back to the reporter
- `product_broadcast`: rare operational or product messages controlled from admin

Deep linking requirements:

- reserve an app URL scheme such as `circle://`
- configure associated domains / universal links before external beta so push and share links open the correct route
- define notification deep-link payloads as typed route targets, for example `circle://upload/:id` and `circle://notifications` during MVP, with `circle://video/:id` added later once a dedicated video route exists
- keep Expo Router linking config checked in and versioned with the app shell

## 16. Moderation Architecture

This is required before public launch.

MVP moderation capabilities:

- hide / unhide video
- viewer-scoped hide creator control
- delete video
- mark upload failed / unsafe
- review latest reports
- inspect uploader session history
- ban device session temporarily or permanently
- expose published support/contact information to satisfy UGC review requirements

Initial moderation mode:

- manual moderation first
- no ML moderation dependency for launch
- new uploads default to `shadow` visibility until manual review or a later trust rule explicitly promotes them
- admin must be able to force all new uploads back to `shadow` instantly with a kill switch
- shadowed uploads should be self-visible to the uploader immediately through the upload-status flow and creator-owned feed focus surfaces
- do not make the uploader guess what happened; always show explicit state labels such as `Under review`

Operational moderation rules:

- private beta can tolerate fully manual review
- public launch requires either a staffed review SLA or a trust-based auto-promote path
- target public-launch moderation SLA: new uploads reviewed within `4h` during staffed windows, with a hard cap fallback policy for unattended periods
- trusted sessions may auto-promote after `3+` clean prior uploads and no active abuse signals
- keep a prioritized moderation queue so newest uploads and high-signal reports surface first
- define moderation coverage ownership before public launch: who reviews, in which timezone, and what happens nights/weekends

MVP content policy baseline:

- allowed: ordinary user-created short-form video that fits published community guidelines
- disallowed: nudity/sexual content, graphic violence, hate or harassment, illegal content, impersonation, spam, and doxxing
- moderators need a short written policy and example-based escalation guide before public launch

App Review strategy:

- do not rely on a human moderator happening to be awake during App Review
- App Review builds or allowlisted review sessions must have a deterministic path where the reviewer can see successful upload outcome without waiting for an unpredictable moderation queue
- review-safe options include self-visible shadow plus explicit status UI, a reviewer allowlist with faster promotion rules, or a tightly scoped review-mode flag in the review environment

Reason:

- manual moderation is slower but far more reliable than hasty automated moderation
- ML can be layered in after we understand abuse patterns
- App Store UGC review requires filtering, reporting, abusive-user blocking, and clear contact information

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
- upload recovery success rate
- webhook processing failures
- video ready latency
- time to first frame
- rebuffer rate
- feed pool hit rate
- feed empty rate
- push send failure rate
- crash-free sessions

Use `Sentry` from day 1.

Ingestion rules:

- mobile analytics batching remains deferred until the API accepts real persisted events
- when implemented, flush on app backgrounding and after playback completion milestones
- when implemented, API accepts batched payloads and writes them asynchronously
- when implemented, workers insert events in bulk and roll up counters instead of doing one insert per client event
- sample or drop low-value noisy events before they reach Postgres if volume spikes
- keep analytics first-party and non-tracking in MVP unless product/legal explicitly approves a tracking posture change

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
9. Reconcile uploads from webhook/server state instead of trusting the client lifecycle.
10. Make feed serving degrade to cached pools and fallback inventory instead of empty responses.

## 19. Security / Privacy

MVP rules:

- no backend secrets in the mobile app
- short-lived signed upload URLs
- session token stored in `SecureStore`
- webhook signature verification required
- rate limit all session creation, feed, upload grant, and report endpoints
- redact PII from logs
- delete hidden/deleted assets by policy, not manually "someday"

Baseline rate-limit strategy:

- key limits by a combination of IP prefix, device/session identifier, and idempotency key where relevant
- do not depend on raw IP alone because mobile carrier NATs will create false positives
- `POST /v1/session`: strict per-IP anonymous creation backstop, currently `30/hour`
- `POST /v1/session/claim` and email auth routes: strict burst limits
- `GET /v1/feed`: session-based rate limit plus stale cached response fallback
- `GET /v1/feed/next`: compatibility-only session-based rate limit if kept enabled
- `POST /v1/uploads`: stricter per-session and per-day caps than feed reads
- `POST /v1/reports`: conservative abuse-prevention limits before the deferred route is registered
- webhook endpoints use signature verification plus dedupe, not generic public rate limiting alone

Webhook verification rules:

- verify `Mux` webhook signatures against the raw request body
- reject stale webhook timestamps outside a short freshness window, target: `5 minutes`
- dedupe webhook deliveries by event id
- keep provider IP allowlisting only as defense in depth, not as the primary trust check

Privacy posture for launch:

- authenticated by default
- collect only the identity needed for account access, abuse control, and notifications
- explicit consent for notifications

Transport and data-protection rules:

- require TLS in transit for every external and internal managed-service connection
- use strict Postgres TLS verification such as `sslmode=verify-full` where supported
- require TLS for Redis traffic used by cache, rate-limit, and queue layers
- rely on managed-provider encryption at rest for Postgres and Redis, and verify it is enabled in production

### 19.1 Apple / App Store Compliance

- complete App Store Connect `App Privacy Details` before external TestFlight or App Review; include first-party collection plus third-party SDK behavior
- publish a public `Privacy Policy` URL and `Terms of Service` URL before submission, and link both from Settings
- because this app requires sign-in, support in-app session revocation with `DELETE /v1/session` and account/data deletion with `DELETE /v1/account`
- answer the App Store age-rating questionnaire conservatively; do not assume a low rating for an unscreened UGC feed
- publish clear support/contact information both in the app and in App Store metadata
- answer export-compliance questions in App Store Connect before TestFlight/App Review; standard platform encryption may be exempt from extra paperwork, but it still must be declared
- do not add the `ATT` prompt or `NSUserTrackingUsageDescription` in MVP unless we introduce tracking across apps/websites or access `IDFA`
- if tracking is introduced later, ATT becomes mandatory before that data flow ships

### 19.2 Mobile Abuse Prevention

- use `App Attest` on supported Apple devices for session creation, upload grants, and other abuse-sensitive endpoints
- use `DeviceCheck` as an additional risk signal for repeat-abuse devices
- roll attestation out gradually and treat failures as risk signals or fallback paths, not as a universal hard block on day 1
- use `Play Integrity` on Android for the same abuse-sensitive endpoints
- gate brand-new authenticated sessions with progressive trust, for example read access first and upload privileges after a short trust window or clean reputation signals
- private beta may rely on rate limits, manual moderation, and smaller cohort controls before full attestation rollout
- public launch should enable the stronger attestation and reputation path

### 19.3 Data Deletion and PII Inventory

- `DELETE /v1/session` is the current-session revocation/logout surface, not the account-deletion surface
- `DELETE /v1/account` deletes the signed-in user profile/auth identities, all linked device sessions, push tokens, notifications, and reporter-owned reports; it immediately removes owned videos from feed/admin review surfaces by marking video assets and visibility as `deleted`, nulling playback IDs, resolving open reports against those videos, and leaving provider asset deletion/hard-delete cleanup to the existing worker retention path
- before public launch, extend deletion coverage if new session-bound stores are added, especially impressions, playback events, analytics events, or support-ticket metadata
- preserve reports and moderation audit logs only in anonymized or legally-required form
- document the PII inventory for launch: IP-derived abuse signals, device/session identifiers, push tokens, uploaded media, and support communications
- document where each data type is stored, its retention window, and who can access it

### 19.4 Broader Privacy Compliance

- if EU or UK users are in scope, treat GDPR-style privacy obligations as applicable from day 1, not as a later enterprise problem
- document the lawful basis for each major data-processing category, especially abuse prevention, notifications, analytics, and support
- keep cross-border data transfers and processor inventory documented
- the public privacy policy must explain deletion scope, retention windows, and contact path for privacy requests

## 20. Testing Strategy

Testing should focus on the failure-prone paths, not vanity coverage.

### 20.1 Mobile

- unit tests for pure functions and state transitions
- component tests for permission, record, feed, and upload UI states
- degraded/offline state tests for feed and upload recovery UI
- accessibility checks for VoiceOver/TalkBack critical flows
- Maestro smoke flows on real builds:
  - open app
  - complete onboarding and sign in
  - watch first video
  - swipe to next video
  - record short video
  - upload successfully
  - open notification
  - verify graceful no-network state

### 20.2 Backend

- contract tests for every public endpoint
- webhook verification tests
- upload lifecycle tests
- upload recovery and reconciliation tests
- feed selection tests
- feed pool refill / fallback tests
- analytics batch ingestion tests
- idempotency tests
- rate limiting tests
- session revocation tests
- App Attest verification and fallback-path tests
- Play Integrity verification and fallback-path tests
- post-deploy smoke test against a real staging database branch

### 20.3 Manual QA Matrix

Private beta minimum:

- one recent iPhone
- one recent Android

Public launch matrix:

- one recent iPhone
- one older iPhone still supported
- one flagship Android
- one mid-range Android
- weak network test
- airplane-mode / resume test
- VoiceOver iOS pass
- TalkBack Android pass

### 20.4 Load and Performance Validation

- run staging load tests before public launch against feed, session creation, upload grant, webhook ingestion, and analytics ingestion paths
- validate both infrastructure behavior and product SLOs, not just raw request throughput
- include warm-path and cold-path measurements so scale-to-zero surprises are visible before launch
- test with realistic feed dedup pressure and small-inventory conditions, not only ideal large-pool scenarios

## 21. Release Strategy

Use:

- `EAS Build` for internal QA and release builds
- `EAS Submit` for TestFlight / Play internal testing / production delivery
- `EAS Update` only for JS-safe fixes after QA

Release lanes:

- `qa`
- `beta`
- `production`

Launch tiers:

- `private beta`: faster iteration, limited cohort, manual moderation can remain stricter, some hardening can roll out progressively
- `public launch`: public App Store / Play release with edge/WAF, moderation SLA, stronger abuse signals, and the full public compliance checklist

Readiness split:

- required before private beta: session security, upload safety, manual moderation capability, basic admin auth, crash reporting, and rollback path
- required before public launch: edge/WAF baseline, public privacy/compliance checklist, moderation SLA or trust-based auto-promote path, full abuse-signal rollout, accessibility baseline, and public support/policy surfaces

Submission asset planning:

- prepare App Store / Play metadata assets before submission crunch, including screenshots, short description, long description, keywords, support URL, and privacy-policy URL
- do not leave store assets as a last-day task after the app binary is already ready

Environment strategy:

- `local`: fast iteration with local env vars and disposable data
- `single-vps-dev`: internal remote stack on one VPS for branch demos, smoke work, or shared debugging; keep it on the same `api` / `worker` / `admin` service split and do not treat it as the production architecture
- `staging`: production-like integrations with separate credentials and safe data
- `production`: isolated secrets, storage, and monitoring
- use `Neon` branches for preview/staging databases when practical
- keep separate `Mux`, `Expo`, and `Sentry` credentials per environment where the provider supports it
- document required secrets in `.env.example` without real values
- define provider key-rotation ownership and cadence for `Mux`, database, Redis, and push credentials

CI/CD minimum bar:

- run `lint`, `typecheck`, unit tests, and migration validation on every PR in `GitHub Actions`
- run installs in CI with a frozen lockfile
- run dependency audit gates for production dependencies at least on `high` / `critical` issues
- auto-deploy admin/API/worker only after CI passes
- validate migrations against a real `Neon` branch in CI before production deploy
- require a production-ready build or `qa` build to pass smoke checks before external beta distribution
- configure deploy health checks on `/health` and a post-deploy smoke probe
- treat EAS build profiles and Railway environments as release artifacts, not ad hoc manual state
- for the internal iPhone QA loop, prefer a dedicated store/TestFlight `qa` build variant plus OTA updates for JS-safe commits rather than treating the dev-client as the primary QA surface
- when the backend dev contour auto-deploys on `dev`, publish OTA only after the remote deploy succeeds; native-affecting mobile commits should trigger a fresh `qa` binary instead
- keep the local dev-client on a separate app identity from the `qa` build so one iPhone can hold both without bundle-id collisions; keep `circle://` reserved for QA/production unless the backend deep-link contract is updated in the same change

Monitoring and alerting baseline:

- keep `Sentry` for app and API exceptions
- add external uptime monitoring for API health and the admin surface
- route alerts to a shared team channel such as Slack or Discord
- watch provider metrics for CPU, memory, restart count, queue lag, and database saturation

Rules for OTA updates:

- never use OTA to paper over native dependency mismatches
- do not ship schema-breaking backend changes without compatibility window
- pair runtime versioning with backend compatibility checks
- set `runtimeVersion` policy explicitly, default target: `fingerprint`
- keep rollback instructions documented
- rollback path: republish the last-known-good bundle to the production channel rather than improvising a hot fix under incident pressure

## 22. Suggested Delivery Phases

## Phase 0: foundation

- repo scaffolding
- seed content plan and ownership
- Expo app shell
- Fastify API shell
- Postgres schema bootstrap
- Mux integration
- EAS + Railway setup
- deep-linking / universal-link setup
- Sentry
- admin auth
- admin service stub deployment
- CI pipeline

## Phase 1: read path first

- authenticated session
- runtime config
- feed endpoint
- Redis-backed feed hot pool
- feed dedup / seen-set
- feed screen
- video playback
- accessibility baseline
- swipe performance tuning

## Phase 2: record and publish

- camera permission flow
- recording UI
- direct upload
- asset ready webhook path
- upload recovery states
- upload reconciliation job
- retention cleanup workers

## Phase 3: notifications + moderation

- Expo push token registration
- notification inbox
- admin moderation UI
- reporting flow
- shadow visibility workflow
- moderation SLA / trust-based auto-promote

## Phase 3.5: private beta gate

- seed content ready
- upload status screen polished
- self-visible shadow flow validated
- App Review strategy chosen
- onboarding / permissions flow validated
- empty state UX validated
- support channel live
- store metadata assets drafted

## Phase 4: hardening before public launch

- smoke E2E
- crash and performance review
- staging load and resilience testing
- API and upload retry hardening

## Supporting Operational Docs

- [Seed Content Plan](./seed-content-plan.md)
- [Community Guidelines](./moderation/community-guidelines.md)
- [Moderator Escalation Guide](./moderation/escalation-guide.md)
- [Moderation Ownership Model](./moderation/ownership-model.md)
- [App Review Strategy](./release/app-review-strategy.md)
- [Private Beta Smoke Checklist](./release/private-beta-smoke-checklist.md)
- [Store Metadata Draft](./release/store-metadata-draft.md)
- [Sentry Setup And Activation](./operations/sentry-setup.md)
- [Everything Is Down Runbook](./operations/everything-is-down-runbook.md)
- [Privacy Policy Draft](./policies/privacy-policy-draft.md)
- [Terms Of Service Draft](./policies/terms-of-service-draft.md)
- analytics batching + rollups
- App Store privacy/compliance checklist
- full accessibility audit
- App Store / Play readiness

## 23. Cost Envelope Beyond Video

Video is not the only bill. We need a rough planning floor for non-media infrastructure too.

As of **2026-04-09**, public pricing suggests this rough launch envelope:

- `Railway Pro`: from `$20/mo` minimum usage for production workspaces
- `Neon Launch`: typical spend around `$15/mo` for intermittent low-load usage
- `Upstash Redis`: fixed plan from `$10/mo`, or pay-as-you-go at `$0.20 / 100k commands`
- `Expo Starter`: `$19/mo` if the free build/update limits become constraining

Operational interpretation:

- if BullMQ is backed by `Upstash`, prefer a fixed plan because Upstash explicitly notes BullMQ polls Redis regularly and can drive command count even while idle
- if queue traffic or command volume grows, compare actual monthly cost against a TCP-native Railway-managed Redis or Valkey service and choose the cheaper stable option
- treat `Sentry`, extra replicas, and optional edge/WAF services as variable add-ons outside this floor

Planning floor before optional observability upgrades and extra replicas:

- roughly `$45-64+/mo` for base compute/data services, plus video costs from the earlier model
- with the illustrative `Mux` model above, the all-in MVP operating envelope is still in a low-hundreds-per-month range, not a five-figure infra problem

## 24. Decisions Explicitly Deferred

Do not decide these until the product proves demand:

- expanded account system beyond the required MVP sign-in surface
- comments
- social graph
- creator profiles
- on-device editing
- live video
- self-hosted transcoding
- full native rewrite

## 25. Revisit Triggers

Revisit the stack only if one of these becomes true:

1. Expo/RN cannot hit swipe/playback targets on real devices.
2. Upload reliability in Expo JS path is materially worse than expected.
3. We need background-resumable uploads that JS-only path cannot deliver well.
4. We need custom camera or media pipeline behavior not reachable through Expo modules.

If that happens, the first escalation is:

- keep the app in Expo/React Native
- add a custom native module for the specific bottleneck

Do not jump straight to a full native rewrite.

## 26. Final Recommendation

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

## 27. Sources

Primary references used for this decision:

- Expo SDK 55: https://expo.dev/changelog/sdk-55
- Expo Router introduction: https://docs.expo.dev/router/introduction/
- Expo Router recommendation for Expo projects: https://docs.expo.dev/develop/dynamic-routes/
- Expo linking overview: https://docs.expo.dev/linking/overview/
- Expo pricing: https://expo.dev/pricing
- EAS Build: https://docs.expo.dev/build/introduction/
- Expo Camera: https://docs.expo.dev/versions/latest/sdk/camera/
- Expo Video: https://docs.expo.dev/versions/latest/sdk/video
- Expo Haptics: https://docs.expo.dev/versions/latest/sdk/haptics/
- Expo notifications setup: https://docs.expo.dev/push-notifications/push-notifications-setup
- Expo notifications API: https://docs.expo.dev/versions/latest/sdk/notifications
- Mux pricing: https://www.mux.com/docs/pricing/video
- Mux direct uploads: https://www.mux.com/docs/guides/upload-files-directly
- Mux React Native video uploads: https://www.mux.com/docs/frameworks/react-native-uploading-videos
- Mux direct upload API: https://www.mux.com/docs/api-reference/video/direct-uploads
- Cloudflare Stream pricing: https://developers.cloudflare.com/stream/pricing/
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Railway pricing: https://docs.railway.com/pricing
- Neon pricing: https://neon.com/pricing
- Upstash pricing: https://upstash.com/docs/redis/overall/pricing
- Upstash + BullMQ: https://upstash.com/docs/redis/integrations/bullmq
- BullMQ overview: https://docs.bullmq.io/
- Drizzle get started: https://orm.drizzle.team/docs/get-started
- Railway docs: https://docs.railway.com/
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple App Privacy Details: https://developer.apple.com/app-store/app-privacy-details/
- Apple Privacy Policy URL in App Store Connect: https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/
- Apple account deletion guidance: https://developer.apple.com/support/offering-account-deletion-in-your-app/
- Apple App Tracking Transparency: https://developer.apple.com/documentation/apptrackingtransparency
- Apple NSUserTrackingUsageDescription: https://developer.apple.com/documentation/bundleresources/information-property-list/nsusertrackingusagedescription
- Apple age rating guidance: https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating
- Apple encryption/export compliance: https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation
- Apple security overview / DeviceCheck / App Attest: https://developer.apple.com/security/
- Google Play Integrity overview: https://developer.android.com/google/play/integrity/overview
- EU data protection overview: https://commission.europa.eu/law/law-topic/data-protection_en
- GDPR for businesses: https://europa.eu/youreurope/business/dealing-with-customers/data-protection/data-protection-gdpr/index_en.htm
