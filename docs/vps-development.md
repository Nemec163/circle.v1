# VPS Development Deployment

This document defines the supported single-box VPS flow for Circle's remote dev stack.

Use it when you want a shared remote environment for internal demos, smoke checks, or debugging without changing the primary managed deploy path.

Do not treat this as the production architecture.

## What This Stack Includes

- `api`
- `worker`
- `admin`
- `postgres`
- `redis`

This is intentionally the same app-plane split the repo already uses elsewhere. The only difference is that the dev VPS bundles Postgres and Redis into the same Docker Compose stack so one machine can come up reproducibly.

## Prerequisites

- Ubuntu/Debian-like VPS with Docker Engine and `docker compose`
- `Node.js 22.22.2+`
- `pnpm 10.32.0`
- open inbound access to:
  - `80` for HTTP validation and redirects
  - `443` for HTTPS ingress

If you want real Mux uploads instead of the stub upload provider, you also need a public HTTPS route to `/v1/webhooks/mux`. The baseline flow below works without Mux credentials.

## Setup

1. Install workspace dependencies:

   ```bash
   pnpm install
   ```

2. Create the VPS env file:

   ```bash
   pnpm dev:vps:setup
   ```

3. Edit `.env.vps.dev`:
   - replace `VPS_PUBLIC_API_BASE_URL` with the public HTTPS API origin
   - replace `VPS_PUBLIC_ADMIN_BASE_URL` with the public HTTPS admin origin
   - set `ADMIN_PUBLIC_BASE_URL` to the same public HTTPS admin origin
   - keep `ADMIN_API_BASE_URL=http://api:3001` unless you rename the API service inside Compose
   - set `ADMIN_SESSION_SECRET` to a unique 32+ character secret
   - keep `NODE_ENV=development` if you want seeded feed + stub uploads without Mux
   - optionally set `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, and `MUX_WEBHOOK_SECRET` if this VPS should exercise the real upload path

## Start The Stack

Bring the stack up end-to-end:

```bash
pnpm dev:vps:up
```

That command will:

- build the `api`, `worker`, and `admin` images
- start `postgres` and `redis`
- run API migrations inside the `api` image
- start `api`, `worker`, and `admin`
- run HTTP smoke checks against the live stack
- print `docker compose ps` output

## Validation

Re-run smoke checks any time:

```bash
pnpm dev:vps:smoke
```

Expected surfaces:

- API health: `http://127.0.0.1:<VPS_API_PORT>/health`
- Runtime config: `http://127.0.0.1:<VPS_API_PORT>/v1/config`
- Admin sign-in: `http://127.0.0.1:<VPS_ADMIN_PORT>/sign-in`
- Public admin ingress: `https://<admin-host>/sign-in`
- Public API ingress: `https://<api-host>/health`

Operational shortcuts:

```bash
pnpm dev:vps:ps
pnpm dev:vps:logs
pnpm dev:vps:logs -- api
pnpm dev:vps:migrate
```

## Stop The Stack

```bash
pnpm dev:vps:down
```

That stops the services but keeps the named Postgres and Redis volumes.

If you need a full reset, run Docker Compose manually with `down --volumes` against `docker-compose.vps-dev.yml`.

## Behavior Notes

- The feed stays non-empty through the seeded `SEED_VIDEO_*` URLs in `.env.vps.dev`.
- If `MUX_*` secrets are blank, uploads fall back to the built-in stub provider.
- The `worker` is still mandatory because it advances stub uploads into `processing` and `ready`.
- Admin stub auth will refuse to issue sessions if `ADMIN_SESSION_SECRET` is short or left on an unsafe default.
- Best-practice dev posture is to keep Docker ports loopback-only and expose the stack only through a TLS reverse proxy on `80/443`.
- Best-practice dev posture is to keep the admin host behind an extra reverse-proxy auth barrier in addition to the app-level admin session.

## Mobile Against This VPS

This stack does not host Metro or Expo.

To point a mobile dev build at the VPS:

- set `EXPO_PUBLIC_API_BASE_URL` to the same host as `VPS_PUBLIC_API_BASE_URL`
- rebuild or restart the mobile client against that API base URL

Keep mobile/dev-client workflows on the existing local path unless you explicitly need a remote API/admin/backend box.
