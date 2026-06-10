# Mobile MVP UI System

Status: active
Date: 2026-04-24
Primary source: Stitch project `Circular Video Stream` (`projects/17243725574182802067`)
Selected design system: `Circle — Mobile 2026` local prototype (`mobile_2026/`) promoted from the monochrome direction

## Purpose

This document turns the chosen mobile design system into a repo-local implementation contract.

Stitch remains the editable design workspace.
`mobile_2026/` is the current implementation prototype for this task.
This repo document is the engineering source of truth for:

- which design system is active
- which screens are canonical for MVP implementation
- which visual rules are binding on the mobile app
- which exported artifacts should be referenced during implementation

## Design Decision

We are promoting `mobile_2026` as the current mobile MVP implementation reference.
It supersedes the earlier 8-screen Stitch-only implementation set for this refactor while preserving the core monochrome product identity.

This means:

- the UI is still monochrome by default
- video/photo content inside circles is the main visual color source
- glass chrome, circular media, and gesture-first feed treatment are now part of the mobile shell
- a 5-slot Mobile 2026 tab bar is allowed: feed, search, record, notifications, profile
- AI accent treatment is allowed only for AI-specific affordances and local creative controls
- all future screen work should align to this system unless the design decision changes in docs and prototype exports together

## Core Visual Rules

### Color

- Background: `#0C0C0E`
- Surface 1: `#151518`
- Surface 2: `#1C1C20`
- Surface 3: `#242428`
- Primary text / active elements: `#FFFFFF`
- Secondary text / inactive elements: `#8E8E93`
- Muted text: `#555558`
- Destructive only: `#FF6B6B`
- Recording only: `#FF3B30`

Rules:

- no colored accent buttons
- no neon glow
- no gradients
- no visible section dividers by default
- destructive red is allowed only for destructive/error states
- recording red is allowed only during active recording
- Mobile 2026 may use softer near-black/off-white token values from `mobile_2026/tokens.css`; the visual contract remains monochrome-first
- AI gradient/accent is an exception only for AI labels, prompt affordances, or filter controls

### Typography

- Family: `Inter` in production UI; `mobile_2026` prototype may reference `Geist` for display, but Expo implementation should not add a font dependency unless explicitly requested
- Wordmark: `circle` lowercase, `Inter Semibold`
- Headlines: `Inter Semibold`
- Body: `Inter Regular`
- Labels: `Inter Medium`
- avoid all-caps for normal multi-word UI copy

### Shape

- video frames: perfect circles
- avatars: perfect circles
- cards: `16px` radius
- buttons: full pill radius
- tab bar: approximately `80px` with safe-area support

### Navigation

Bottom tab bar must remain consistent across main Mobile 2026 screens:

- 5 items, icon-first
- feed
- search
- center record button, larger white action
- notifications
- profile
- `Settings` remains a drill-in surface from profile/settings links, not a separate tab
- active icon: white
- inactive icon: gray

### Language

UI copy must stay human and non-technical.

Examples:

- `Preparing your circle...`
- `Swipe for next`
- `your circle is now published`

Avoid internal-system language or backend status codes in user-facing strings.

## Canonical MVP Screens

These are the current reference surfaces engineers should use during implementation.

### Mobile 2026 Prototype Screens

| Surface       | Local source                         | Implementation note |
| ------------- | ------------------------------------ | ------------------- |
| Feed          | `mobile_2026/FeedScreen.jsx`         | Preserve real feed queue/playback data. Local like/share affordances must not invent backend state. |
| Record        | `mobile_2026/RecordScreen.jsx`       | Preserve real `expo-camera`, local draft persistence, and upload intent flow. |
| Upload status | `mobile_2026/UploadStatusScreen.jsx` | Preserve webhook-source-of-truth status and retry/recovery behavior. |
| Profile       | `mobile_2026/ProfileScreen.jsx`      | Use real signed-in profile and uploads data. Auth is required before this surface. |
| Notifications | `mobile_2026/ProfileScreen.jsx`      | Preserve mark-read and deep-link behavior. |
| Search        | `mobile_2026/ProfileScreen.jsx`      | MVP-safe local search only unless backend search is explicitly added. |
| Onboarding    | `mobile_2026/Onboarding.jsx`         | Required first-run route before auth and app access. |
| Primitives    | `mobile_2026/Primitives.jsx`         | Translate to React Native components, not DOM/CSS shims. |

### Previous Stitch Monochrome Screens

The previous Stitch exports remain useful for historical comparison and the base monochrome palette, but are no longer the only implementation references for this refactor.

| Surface          | Stitch screen                                                            | Local screenshot                                            | Local HTML                                                |
| ---------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------- |
| Feed primary     | `projects/17243725574182802067/screens/9f57226565d54853abef520d1cd1e4e4` | `docs/design/stitch/screens/feed-palette-a-monochrome.png`  | `docs/design/stitch/html/feed-palette-a-monochrome.html`  |
| Feed empty state | `projects/17243725574182802067/screens/9f6e5b6f4fc04beeba8fea9b4a0e4b41` | `docs/design/stitch/screens/feed-empty-state.png`           | `docs/design/stitch/html/feed-empty-state.html`           |
| Record preview   | `projects/17243725574182802067/screens/85a04720b6154d33bbeff75227bafa0b` | `docs/design/stitch/screens/record-camera-preview-mono.png` | `docs/design/stitch/html/record-camera-preview-mono.html` |
| Record active    | `projects/17243725574182802067/screens/775e8615888d435db76b02e25a1ee01f` | `docs/design/stitch/screens/record-active-recording.png`    | `docs/design/stitch/html/record-active-recording.html`    |
| Notifications    | `projects/17243725574182802067/screens/1d28bb49530042f6b791a38a652e95f9` | `docs/design/stitch/screens/notifications-mono.png`         | `docs/design/stitch/html/notifications-mono.html`         |
| Profile          | `projects/17243725574182802067/screens/f6ec6b4af54f48838585fb14acb8f64d` | `docs/design/stitch/screens/profile-mono.png`               | `docs/design/stitch/html/profile-mono.html`               |
| Settings         | `projects/17243725574182802067/screens/466d5ad83f5d42a3bba0d590617528d1` | `docs/design/stitch/screens/settings-mono.png`              | `docs/design/stitch/html/settings-mono.html`              |
| Upload status    | `projects/17243725574182802067/screens/d067ccb347614f55b2b4268d9e4e9fa1` | `docs/design/stitch/screens/upload-processing-mono.png`     | `docs/design/stitch/html/upload-processing-mono.html`     |

## Screen Inventory Policy

Previous policy kept only these 8 screens as the final MVP set:

1. `Feed — Palette A: Monochrome`
2. `Feed: Empty State`
3. `Record: Camera Preview Mono`
4. `Record: Active Recording`
5. `Upload Processing Mono`
6. `Notifications Mono`
7. `Settings Mono`
8. `Profile Mono`

Treat the following as rejected drafts and do not implement against them unless explicitly promoted:

- old brutalist / raw archive screens
- green-accent screens
- muted violet and soft coral palette trials
- monochrome duplicates not promoted into the canonical list above

## Milestone Scope Notes

The `mobile_2026/` prototype contains creative affordances that are useful for
visual direction but are not binding MVP functionality.

- Preset filters such as warm, mono, and vivid are deferred for this milestone.
  Do not add filter controls unless the app also adds the required media
  processing or metadata model, moderation implications, and QA coverage.
- Caption editing is deferred as a product feature. Upload and moderation UX may
  show existing server-provided captions, but new creator-entered caption flows
  need an explicit API/schema/moderation pass before implementation.
- Local AI labels, prompt chips, or preview-only metadata may use the documented
  AI accent treatment only when they do not imply video transformation or
  published metadata that the backend cannot preserve.

## Engineering Guidance

### What is binding

- color palette and monochrome rule
- circular media framing
- Mobile 2026 tab/chrome structure
- humane UI copy tone
- visible upload-state and empty-state surfaces
- first app open must complete the Mobile 2026 onboarding reference before app access
- official Apple/Google sign-in controls are allowed as a provider-compliance exception inside the monochrome shell
- local email/password auth appears as monochrome text inputs and pill actions in the required auth surface
- after onboarding, sign-in is mandatory before feed, record, uploads, notifications, or profile access
- search must stay MVP-safe unless backed by real API support
- AI/filter controls are local UI metadata unless media-processing support is explicitly introduced

### What is illustrative

- placeholder content
- exact usernames, counts, and thumbnails
- incidental spacing within exported HTML
- any alternate-color drafts still present in Stitch

### Implementation preference

When implementing, prefer:

- the `mobile_2026` source files for this refactor
- Mobile 2026 tokens from `mobile_2026/tokens.css`
- the code-facing mirror in `packages/design-tokens`
- the Stitch exports in `docs/design/stitch/` only as historical/base-monochrome references
- architecture and UX constraints in `docs/mobile-mvp-architecture.md`

Do not implement against:

- violet, coral, neon, or mixed-variant drafts
- screens not listed above unless explicitly promoted into this document

## Update Workflow

If the design changes:

1. update the selected design system or canonical screens in Stitch
2. refresh exported artifacts in `docs/design/stitch/` or the promoted local prototype directory
3. update this document in the same change
4. if implementation constraints changed, update `docs/mobile-mvp-architecture.md` too
