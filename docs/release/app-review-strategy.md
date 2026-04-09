# App Review Strategy

Status: chosen for private beta  
Last updated: 2026-04-10

## Decision

Circle will use a review-safe environment with pre-seeded approved content,
self-visible shadow uploads, and explicit upload status UI. The review path
must not depend on a human moderator being awake.

This is the default strategy unless a later release introduces a tightly scoped
review-mode flag or reviewer allowlist.

## Why This Strategy Wins

- It matches the current product architecture.
- It avoids special-case reviewer code paths unless they become necessary.
- It gives Apple reviewers a deterministic happy path for both watch and upload flows.
- It keeps moderation honest instead of pretending live manual review will always be available.

## Reviewer-Safe Environment Rules

- Seed at least 30 approved playable clips before submitting a review build.
- Keep uploads enabled for the review environment unless the release is explicitly read-only.
- Keep manual moderation enabled.
- Rely on self-visible shadow plus clear `/upload/[id]` status text for reviewer uploads.
- Do not require a reviewer to wait for an unpredictable publish decision.

## Review Happy Path

1. Reviewer opens the app and immediately sees a non-empty feed.
2. Reviewer can record and submit a clip.
3. Reviewer can reopen the upload detail screen and see explicit status:
   - `Uploading`
   - `Processing`
   - `Under review`
   - `Published`
   - `Rejected`
4. If the upload is not publicly promoted during review, the reviewer still sees a successful, honest creator outcome through self-visible shadow and status UI.

## Submission Notes Draft

Use a version of this note in App Store Connect review notes:

> Circle is a short-video app with user-generated content. Review builds ship
> with seeded approved content so the feed is never empty. User uploads are
> visible to the uploader immediately through an explicit upload-status screen
> even when public publication remains under manual review. Reporting, blocking,
> moderation, and support flows are available in the app and admin tooling.

## Fallback If Review Requires More Determinism

If review feedback shows this baseline is still too ambiguous, the next allowed
step is:

- reviewer allowlist with faster promotion rules in the review environment

Do not introduce a broad public bypass flag just for convenience.
