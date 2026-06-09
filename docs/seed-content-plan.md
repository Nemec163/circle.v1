# Seed Content Plan

Date: 2026-04-09

Status update: 2026-06-10 — shared dev currently has `1` live playable upload, below the `30` clip minimum. Do not expand external TestFlight testing until the admin product-ready QA gate clears `seed_inventory_below_private_beta_minimum`.

## Ownership
- Owner: founding team / internal testers before any external invite.
- Backstop: a moderator or admin can verify inventory health from the admin shell before opening the beta.

## Intake Path
- Primary path: use the same mobile record/upload flow as external creators.
- Recovery path: if the mobile flow is blocked, use a small admin-assisted import only to restore the minimum healthy inventory.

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

## Related Docs

- [App Review Strategy](./release/app-review-strategy.md)
- [Private Beta Smoke Checklist](./release/private-beta-smoke-checklist.md)
