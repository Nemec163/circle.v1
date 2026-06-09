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
  - `80` for HTTP
  - `443` for HTTPS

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

   The setup command creates it from `.env.vps.dev.example` when the file is missing.
   - replace `VPS_PUBLIC_API_BASE_URL` with the VPS IP or DNS name for the API
   - replace `VPS_PUBLIC_ADMIN_BASE_URL` with the VPS IP or DNS name for admin
   - keep `ADMIN_API_BASE_URL=http://api:3001` unless you rename the API service inside Compose
   - set `ADMIN_SESSION_SECRET` to a unique 32+ character secret
   - for any internet-exposed VPS, set `ADMIN_AUTH_MODE=oauth`; if you temporarily keep `ADMIN_AUTH_MODE=stub` for dev, require a Caddy `basicauth` gate and set `ADMIN_ALLOW_PUBLIC_STUB_AUTH=true`
   - keep `NODE_ENV=development` if you want stub uploads without Mux while preserving the app's honest empty-feed behavior
   - optionally set `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, and `MUX_WEBHOOK_SECRET` if this VPS should exercise the real upload path
   - set `OPENAI_API_KEY` when this VPS should exercise live AI moderation instead of the manual-allow fallback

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

Expected loopback-only surfaces:

- API health: `http://127.0.0.1:<VPS_API_PORT>/health`
- Runtime config: `http://127.0.0.1:<VPS_API_PORT>/v1/config`
- Admin sign-in: `http://127.0.0.1:<VPS_ADMIN_PORT>/sign-in`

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

- If there are no live published uploads, the feed should return its honest empty state instead of masking the gap with seeded fallback clips.
- If `MUX_*` secrets are blank, uploads fall back to the built-in stub provider.
- If `OPENAI_API_KEY` is blank, moderation preflight stays conservative by returning manual review outcomes; the admin moderation page shows this through the readiness panel.
- The `worker` is still mandatory because it advances stub uploads into `processing` and `ready`.
- Admin stub auth will refuse to issue sessions if `ADMIN_SESSION_SECRET` is short or left on an unsafe default.

## Public Ingress With Caddy

If you front the VPS with Caddy, use the packaged server's legacy `basicauth` directive.

Example:

```caddyfile
circle.nemec.app {
  encode zstd gzip
  basicauth {
    circle <bcrypt-hash>
  }
  reverse_proxy 127.0.0.1:3000 {
    header_up Host {http.request.host}
  }
}

api.circle.nemec.app {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3001 {
    header_up Host {http.request.host}
  }
}
```

Using `basic_auth` instead of `basicauth` on the currently installed Ubuntu/Debian Caddy package causes config validation to fail and takes down external `80/443` ingress even while the Dockerized admin/api services stay healthy on loopback.

## Mobile Against This VPS

This stack does not host Metro or Expo.

To point the commit-driven iPhone QA lane at the VPS:

- set `EXPO_PUBLIC_API_BASE_URL` in the Expo `preview` environment to the same host as `VPS_PUBLIC_API_BASE_URL`
- keep `APP_VARIANT=qa` in that same Expo environment
- use the `qa` TestFlight build documented in [docs/mobile-dev-cicd.md](./mobile-dev-cicd.md)

For local Metro debugging, keep mobile/dev-client workflows on the existing local path unless you explicitly need the remote API/admin/backend box.
