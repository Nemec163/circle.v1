# Local Development

This repo now has one supported local happy path for getting to a clickable app without hand-assembling every service.

## Prerequisites

- `Node.js 22.22.2+`
- `pnpm 10.32.0`
- Docker Desktop or another Docker engine with `docker compose`
- Optional:
  - iOS Simulator for `pnpm dev:stack:ios`
  - Android Emulator for `pnpm dev:stack:android`

## Fastest Clickthrough

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Start the full local stack:

   ```bash
   pnpm dev:stack:web
   ```

That command will:

- create `.env.local` from `.env.example` if you have not made one yet
- start local `Postgres` and `Redis`
- run API migrations
- start `api`, `worker`, and `admin`
- launch Expo in `web` mode so you can click through immediately

Local URLs:

- API health: [http://localhost:3001/health](http://localhost:3001/health)
- Admin sign-in: [http://localhost:3000/sign-in](http://localhost:3000/sign-in)

## Mobile Targets

Use one of these commands depending on where you want to click through:

```bash
pnpm dev:stack:ios
pnpm dev:stack:android
pnpm dev:stack:device
```

Target-specific behavior:

- `ios`: mobile app talks to `http://localhost:3001`
- `android`: mobile app talks to `http://10.0.2.2:3001`
- `device`: script auto-detects your LAN IP and points the app at `http://<your-ip>:3001`

If device autodetection picks the wrong address, set this in `.env.local`:

```bash
DEV_PUBLIC_API_BASE_URL=http://192.168.1.20:3001
```

## Manual Flow

If you want to run pieces separately:

```bash
pnpm dev:setup
pnpm dev:infra:up
pnpm dev:migrate
pnpm dev:api
pnpm dev:worker
pnpm dev:admin
pnpm dev:mobile:web
```

When you are done with local infra:

```bash
pnpm dev:infra:down
```

## Local Behavior

- Feed works immediately from the seeded `SEED_VIDEO_*` URLs in `.env.local`.
- Uploads work without Mux in local development:
  - when `MUX_TOKEN_ID` and `MUX_TOKEN_SECRET` are empty, the API falls back to the built-in `stub` upload provider
  - the worker is still required so stub uploads advance into `processing` and then `ready`
- Admin auth stays in `stub` mode unless you explicitly wire OAuth.
