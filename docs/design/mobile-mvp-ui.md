# Mobile MVP UI System

Status: active  
Date: 2026-04-09  
Primary source: Stitch project `Circular Video Stream` (`projects/17243725574182802067`)  
Selected design system: `Circle — Monochrome` (`assets/13523277071771386849`, version `3`)

## Purpose

This document turns the chosen Stitch design system into a repo-local implementation contract.

Stitch remains the editable design workspace.
This repo document is the engineering source of truth for:

- which design system is active
- which screens are canonical for MVP implementation
- which visual rules are binding on the mobile app
- which exported artifacts should be referenced during implementation

## Design Decision

We are standardizing the mobile MVP on `Circle — Monochrome`.

This means:

- the UI is monochrome by default
- video/photo content inside circles is the main visual color source
- no green, violet, coral, or other accent-system variants should be used in product UI
- all future screen work should align to this system unless the design decision changes in docs and Stitch together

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

### Typography

- Family: `Inter` everywhere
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

Bottom tab bar must remain consistent across main screens:

- 3 items, icon-only
- left: home
- center: record button, larger white circular action
- right: profile
- right tab lands on `Profile`; `Settings` is a drill-in surface from that profile screen, not a separate tab
- active icon: white
- inactive icon: gray

### Language

UI copy must stay human and non-technical.

Examples:

- `Preparing your circle...`
- `Swipe for next`
- `maya watched your circle`

Avoid internal-system language or backend status codes in user-facing strings.

## Canonical MVP Screens

These are the exported reference screens engineers should use during implementation.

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

Keep only these 8 screens as the final MVP set:

1. `Feed — Palette A: Monochrome`
2. `Feed: Empty State`
3. `Record: Camera Preview Mono`
4. `Record: Active Recording`
5. `Upload Processing Mono`
6. `Notifications Mono`
7. `Settings Mono`
8. `Profile Mono`

Treat the following as rejected drafts and do not implement against them:

- old brutalist / raw archive screens
- green-accent screens
- muted violet and soft coral palette trials
- monochrome duplicates not promoted into the canonical list above

## Engineering Guidance

### What is binding

- color palette and monochrome rule
- circular media framing
- icon-only bottom nav structure
- humane UI copy tone
- visible upload-state and empty-state surfaces
- when auth is enabled in the profile surface, official Apple/Google sign-in controls are allowed as a provider-compliance exception inside the monochrome shell
- local email/password auth may appear in the profile surface as monochrome text inputs and pill actions under the same shell; do not break it into a separate onboarding funnel

### What is illustrative

- placeholder content
- exact usernames, counts, and thumbnails
- incidental spacing within exported HTML
- any alternate-color drafts still present in Stitch

### Implementation preference

When implementing, prefer:

- design tokens from `docs/design/stitch/system/circle-monochrome.tokens.json`
- the generated code-facing mirror in `packages/design-tokens`
- the canonical screen exports in `docs/design/stitch/`
- architecture and UX constraints in `docs/mobile-mvp-architecture.md`

Do not implement against:

- violet, coral, neon, or mixed-variant drafts
- screens not listed above unless explicitly promoted into this document

## Update Workflow

If the design changes:

1. update the selected design system or canonical screens in Stitch
2. refresh exported artifacts in `docs/design/stitch/`
3. update this document in the same change
4. if implementation constraints changed, update `docs/mobile-mvp-architecture.md` too
