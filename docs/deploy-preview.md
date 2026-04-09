# Preview Deploy Baseline

Date: 2026-04-09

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
- Env: `NEXT_PUBLIC_API_BASE_URL`, admin auth settings.

## Mobile
- Build path: EAS profiles in `apps/mobile/eas.json`.
- Preview distribution: internal build via the `preview` profile.
