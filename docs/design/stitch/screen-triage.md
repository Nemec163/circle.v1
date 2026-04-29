# Stitch Screen Triage

Status: active
Date: 2026-04-24
Project: `Circular Video Stream` (`projects/17243725574182802067`)

## Current Implementation Reference

`mobile_2026/` is promoted as the current mobile implementation reference for the Mobile 2026 refactor.
The previous Stitch monochrome screens remain historical/base-palette references, but code review should not block Mobile 2026 surfaces solely because they are absent from the old 8-screen table.

Promoted local sources:

1. `mobile_2026/FeedScreen.jsx`
2. `mobile_2026/RecordScreen.jsx`
3. `mobile_2026/UploadStatusScreen.jsx`
4. `mobile_2026/ProfileScreen.jsx`
5. `mobile_2026/Onboarding.jsx`
6. `mobile_2026/Primitives.jsx`
7. `mobile_2026/tokens.css`
8. `mobile_2026/mobile.css`

## Previous Final MVP Screens

1. `Feed — Palette A: Monochrome`
2. `Feed: Empty State`
3. `Record: Camera Preview Mono`
4. `Record: Active Recording`
5. `Upload Processing Mono`
6. `Notifications Mono`
7. `Settings Mono`
8. `Profile Mono`

## Rejected: Old Brutalist / Raw Archive

- `Record: Active State`
- `Feed: Playback`
- `Notifications & Settings`
- `Upload: Processing & Error`

Reason:

- old `RAW ARCHIVE` direction
- combined/non-canonical surfaces
- no longer aligned with `Circle — Monochrome`

## Rejected: Green Palette

- `Feed: Primary View`
- `Record: Camera Preview` variants with green accents
- `Profile: User Archive` green variants
- `Circle Notifications` variants
- `Upload & Settings Side-by-Side`
- `Notifications`

Reason:

- green accent direction rejected
- physical camera treatment worse than the selected mono path

## Rejected: Trial Palettes

- `Feed: Monochrome White Variant`
- `Circle: Muted Violet Feed`
- `Feed: Soft Warm Coral Variant`

Reason:

- alternate palette explorations not selected for MVP

## Rejected: Duplicate Mono Screens

- duplicate `Feed: Empty State`
- duplicate `Settings Mono`
- duplicate `Profile Mono`
- duplicate `Upload Processing Mono`
- duplicate `Record Active`

Reason:

- duplicates should not become separate implementation references

## Implementation Rule

Use `mobile_2026/` for the active Mobile 2026 port.
Do not reintroduce rejected green/violet/coral/brutalist drafts unless this file and `docs/design/mobile-mvp-ui.md` are updated together.
