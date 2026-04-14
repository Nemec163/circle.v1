# Deploy Baselines

Date: 2026-04-09

## Managed Preview

Managed preview and production-leaning deploys still default to the Railway/Neon shape described below.

## API
- Target: Railway service for `apps/api`.
- Boot command: `pnpm --filter @circle/api start`.
- Env: `DATABASE_URL`, `REDIS_URL`, runtime config vars, Mux secrets.

## Worker
- Target: separate Railway service for `apps/worker`.
- Boot command: `pnpm --filter @circle/worker start`.
- Env: same Redis and database coordinates as API.

## Admin
- Target: separate Railway service for `apps/admin`.
- Boot command: `pnpm --filter @circle/admin start` after build.
- Env: `ADMIN_API_BASE_URL`, `ADMIN_PUBLIC_BASE_URL`, `ADMIN_SESSION_SECRET`, `NEXT_PUBLIC_API_BASE_URL`, and admin auth settings.

## Mobile
- Build path: EAS profiles in `apps/mobile/eas.json`.
- Internal iPhone QA path: TestFlight build via the `qa` profile.
- JS-safe mobile commits publish OTA updates to channel `qa` after the dev VPS deploy succeeds.
- Operational details live in [docs/mobile-dev-cicd.md](./mobile-dev-cicd.md).

## Single-VPS Dev

For a scripted single-box dev environment on a VPS, use [`docs/vps-development.md`](./vps-development.md) plus:

- `pnpm dev:vps:setup`
- `pnpm dev:vps:up`
- `pnpm dev:vps:smoke`

That VPS surface is for internal development/debugging. It is not the primary managed deploy path for preview or production.
