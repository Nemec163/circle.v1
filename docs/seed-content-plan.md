# Seed Content Plan

Date: 2026-04-09

Status update: 2026-06-10 — shared dev currently has `30` live playable uploads, meeting the private-beta minimum. Do not treat this as public-launch ready until the healthier `100+` playable clip target is reached and `pnpm smoke:product-ready` clears the remaining AI/Mux/calibration gates.

## Ownership
- Owner: founding team / internal testers before any external invite.
- Backstop: a moderator or admin can verify inventory health from the admin shell before opening the beta.

## Intake Path
- Primary path: use the same mobile record/upload flow as external creators.
- Recovery path: if the mobile flow is blocked, use a small admin-assisted import only to restore the minimum healthy inventory.
- Operator tool: `pnpm seed:inventory -- --dir ./seed-clips --target 30` creates uploads from a local directory using the deployed API. Add `--publish-reviewed` only when the seed owner has already reviewed the clips and wants the tool to approve them through the admin moderation action. Without that flag, the clips remain in the normal moderation queue.

## Launch Target
- Minimum before first external tester: 30 clips.
- Preferred healthier floor before first broad beta wave: 50 clips.
- Public-launch readiness target: 100+ playable clips.

## Seed Checklist
- Count: 30-50 before first tester.
- Status: every seed clip must be playable and moderation-reviewed.
- Owner: one named internal owner signs off the inventory before invites go out.

## Signoff Evidence

- admin queue confirms clips are approved or otherwise in the intended visible state
- feed returns non-empty playable inventory for a clean signed-in session
- at least one recent device smoke run confirms seeded content renders as expected
- `pnpm seed:inventory -- --dir ./seed-clips --dry-run` shows how many additional clips are needed before importing anything

## Related Docs

- [App Review Strategy](./release/app-review-strategy.md)
- [Private Beta Smoke Checklist](./release/private-beta-smoke-checklist.md)
