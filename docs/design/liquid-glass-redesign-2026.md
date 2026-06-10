# Circle — Liquid Glass redesign spec (2026)

Date: 2026-06-10. Source: verified research of Apple HIG (batch-updated 2026-06-08), WWDC25/26 materials, 2026 short-video UX convergence, and Expo SDK 55 capabilities. This document is the single source of truth for the R9 redesign waves; every implementation task references section numbers here.

## 1. Design direction

Circle stays a dark-only, video-first app. We adopt Apple's Liquid Glass design language the way Apple prescribes it in the 2026 HIG:

- Liquid Glass is a **floating functional layer** for navigation and controls ONLY. It never appears in the content layer (feed video, cards with data, lists).
- Two glass variants: **regular** (blur + luminosity adjust — for text-heavy chrome: tab bar, headers, sheets) and **clear** (highly translucent — ONLY for small controls floating over video, always paired with a dim/scrim treatment when content under it can be bright).
- Glass is **colorless by default**; monochromatic icons/text on glass. Tint at most 1–2 prominent controls per screen (background tint, not label tint).
- No glass-on-glass. Keep at most ~4 glass/blur surfaces per screen; over moving video only small surfaces.
- iOS 27 nuance: Apple itself dialed glass back — "only some elements catch the light". Restraint is canon, not a compromise.

## 2. Foundations (packages/design-tokens)

### 2.1 Color

- `background`: feed and any video surface use true black `#000000` (OLED, media-app convention); non-media screens use near-black `#0A0A0C`. Introduce `backgroundMedia` and keep `background` for system screens.
- Keep the existing dark palette; consolidate the ~40 hardcoded rgba/hex literals found across screens into tokens. Every literal must map to: `glassFill`, `glassBorder`, `scrimStrong`, `scrimSoft`, semantic colors (`destructive`, `success`, `warning`), or text levels.
- Text levels (vibrancy-inspired): `textPrimary` (white), `textSecondary` (~72% white), `textTertiary` (~48% white), `textQuaternary` (~28% white, disabled only).
- Contrast: every text/background pair ≥ 4.5:1 (aim 7:1 for body over scrims). Scrims over video are tested at the brightest plausible frame.
- Scrim spec for text-over-video: vertical gradient black 40% → 0% (bottom metadata), 35% flat dim layer under clear-glass controls when video can be bright.

### 2.2 Typography (Apple text styles, SF defaults)

Replace all inline font sizes with tokens matching the Apple Large-default scale:

| Token | size/line | weight |
|---|---|---|
| `largeTitle` | 34/41 | 700 |
| `title1` | 28/34 | 700 |
| `title2` | 22/28 | 700 |
| `title3` | 20/25 | 600 |
| `headline` | 17/22 | 600 |
| `body` | 17/22 | 400 |
| `subheadline` | 15/20 | 400 |
| `footnote` | 13/18 | 400 |
| `caption1` | 12/16 | 400 |
| `caption2` | 11/13 | 400 |

System font (SF on iOS via RN default). No custom display faces.

### 2.3 Shape

- **Capsule** is the default control shape: `radius = height / 2` (buttons, pills, search field, tab bar container).
- **Concentric corners** for nested containers: `innerRadius = outerRadius − inset` (cards inside sheets, thumbnails inside cards). Add `shape.concentric(outer, inset)` helper.
- Card radii consolidate to tokens: `radiusCard` (24) and `radiusSheet` (28→ keep, sheets got rounder in 2025/26).
- Min hit target 44×44pt everywhere.

### 2.4 Motion

Adopt Apple's spring presets as tokens (for `Animated.spring`/Reanimated):

- `motion.spring.smooth` — no bounce (damping high), default duration feel ~0.5s — screen-level transitions, overlay fades.
- `motion.spring.snappy` — slight bounce (~0.15) — buttons, toggles, badges.
- `motion.spring.bouncy` — playful (~0.3) — reaction badge commit.
- Respect `Reduce Motion`: all decorative springs degrade to opacity-only.

### 2.5 Iconography

Migrate Feather → **SF Symbols** via `expo-symbols` (Material symbol fallback on Android is built into SDK 55 beta). Keep the existing string-alias Icon API (`volume_2`, `search`, …) — one mapping table from alias → SF Symbol name (e.g. `volume_2` → `speaker.wave.2.fill`, `search` → `magnifyingglass`). Monochrome rendering on glass; hierarchical rendering allowed in content lists.

## 3. Materials implementation (apps/mobile)

New primitive `GlassSurface` (src/components/glass-surface.tsx):

- iOS 26+ (`isLiquidGlassAvailable()` from `expo-glass-effect`): render `GlassView` (variant prop: `regular` | `clear`).
- Fallback (Android, older iOS, **and** `AccessibilityInfo.isReduceTransparencyEnabled`): current translucent rgba fill + hairline border (the existing `glassSheet`/`glassBorderStrong` look) — this is exactly Apple's prescribed graceful degradation.
- Never animate opacity of a glass surface; animate transform/position only.
- Props: `variant`, `shape` (`capsule` | radius), `dimUnderlay` (bool — adds the 35% dim layer for clear-over-bright-video).

## 4. Chrome redesign

### 4.1 Tab bar (BottomNav)

Floating glass capsule, Apple 2026 tab bar anatomy:

- Detached from screen edge: floats with horizontal margins ≥16 and bottom inset above home indicator.
- `GlassSurface variant=regular shape=capsule`; content peeks through underneath; feed content extends edge-to-edge UNDER the bar (no solid background strip).
- Monochromatic SF Symbol tabs; active tab = filled symbol + `textPrimary`, inactive = `textTertiary`. Badge: red oval, white caption2 text (current `9+` logic stays).
- Record button stays the prominent center action (this is our one tinted prominent control — white capsule, black symbol).
- Keep JS Tabs + custom tabBar (expo-router NativeTabs is still alpha; revisit when stable — noted in §8).

### 4.2 Headers (TopNav → AppHeader)

One shared header component, two modes:

- **Tab roots** (notifications, profile, search): large-title pattern — `largeTitle` text on background, no glass, no back button.
- **Pushed/modal screens** (settings, uploads, upload detail, record): compact glass toolbar — leading back chevron (`chevron.left`, 44pt target, `router.back()`), center `headline` title, trailing optional action. `GlassSurface regular`, capsule or bar shape, floats over content with scroll-edge fade (soft gradient under the bar instead of a hard border).

### 4.3 Sheets (report-sheet, record compose)

- `radiusSheet` concentric corners, grabber handle, `GlassSurface regular` background (fallback: current dark sheet), half-height detent look for the report sheet (comments-style: content behind keeps playing).

## 5. Screen-by-screen

### 5.1 Feed (the product)

2026 short-video convergence (verified: Instagram switched March 2026):

- **Single tap = pause/play** (replaces the just-shipped tap-to-toggle-sound). Show a brief center pause glyph on tap.
- **Explicit mute toggle button** — small clear-glass circular button, top-right of the video frame (`speaker.wave.2.fill` / `speaker.slash.fill`), wired to the existing `feed-sound` store (keep store semantics: session-wide, default muted).
- **Double-tap = react** (commit the primary reaction with the bouncy badge — reuse existing reaction machinery; swipe reactions stay).
- **Right-edge action rail**, thumb-zone: report/hide overflow (existing three-dot), reaction. Vertical stack of clear-glass circular buttons over the video edge.
- **Bottom metadata on gradient scrim** (40%→0%): creator/relative-time/`Next circle` rail button move onto the scrim; no boxed chrome over video.
- Tab bar floats over the video; video is full-bleed true-black behind.
- Buffering spinner and empty/error states keep current logic, restyled with tokens.

### 5.2 Record

- Full-screen camera, minimal chrome: one dominant capsule record button bottom-center (existing countdown ring stays), quiet right tool rail (flip, torch) as clear-glass circles, close (×) top-left in glass circle.
- Compose/draft sheet per §4.3; draft preview keeps its sound toggle.

### 5.3 Onboarding / Auth / Permissions

- Large-title typography, body per scale, one white capsule primary button + glass secondary per screen, skip always visible (`textSecondary`), progressive value-first copy (already done in F6) — visual restyle only.

### 5.4 Profile / Settings / Uploads / Notifications / Search

- Tab roots get large-title headers; pushed screens get glass toolbars (§4.2).
- List rows: SF Symbols leading, `body` text, `chevron.right` trailing, hairline separators `glassBorder`; 44pt min row height; grouped sections with `footnote` uppercase headers → actually title-case per 2026 HIG.
- Shared `AppButton` (primary white capsule / secondary glass / destructive tinted) replaces ad-hoc buttons.
- Skeletons get a shimmer pass (animated gradient, Reduce Motion → static).
- Upload detail (R3 leftover): expired upload target → explicit copy + "Запросить новую ссылку" CTA instead of silent disabled button.

## 6. Accessibility (hard requirements)

- Reduce Transparency → all `GlassSurface` fall back to opaque translucent fills (automatic via primitive).
- Reduce Motion → springs degrade (token-level helper).
- Contrast ≥4.5:1 over the brightest video frame for any text on scrim.
- All existing testIDs and accessibility labels preserved; new controls get labels (mute, pause, rail buttons).

## 7. Dependencies & delivery

- Add (expo install, SDK 55-pinned): `expo-glass-effect`, `expo-symbols`, `expo-blur`.
- These are native modules → this redesign ships as ONE TestFlight build (~2h pipeline); all subsequent tweaks are OTA.
- `expo-haptics` note: iOS suppresses haptics while camera is active — don't rely on haptics on the record screen.

## 8. Deferred / revisit

- expo-router `NativeTabs` (real UITabBarController glass bar + `minimizeBehavior`) — alpha now; revisit when stable.
- Tab-bar minimize-on-scroll, search as semantic trailing tab.
- `@expo/ui` SwiftUI BottomSheet for the report sheet once stable (mid-2026 target).
- Comments half-sheet (no comments feature yet).

## 9. Implementation waves (R9)

- **R9.A Foundations**: tokens (color/typography/shape/motion), deps, `GlassSurface`, `AppButton`, `AppHeader`, Icon→SF Symbols bridge, shimmer skeleton. No screen rewrites yet; screens keep compiling via old tokens kept as aliases.
- **R9.B Chrome**: BottomNav floating glass capsule, headers migration per screen mode, sheets.
- **R9.C Screens**: feed card interaction model + scrim/rail (§5.1), record (§5.2), then the flat screens (§5.3–5.4) including R3 leftovers.
- **R9.D Sweep**: kill remaining hardcoded literals (lint-able via grep), a11y pass, Maestro/test updates, full validate, TestFlight build, manual QA on iPhone.

Each wave: `pnpm validate` + iOS export smoke green before commit; one TestFlight build at the end of R9 (native deps land in R9.A but the build is only needed for device QA).
