# VPS Dev CI/CD

This document covers the branch-driven dev deploy path for the single-VPS Circle stack.

It complements [docs/vps-development.md](./vps-development.md):

- `docs/vps-development.md` explains the supported single-box app layout.
- This document explains how to bootstrap the actual server and wire GitHub Actions to auto-deploy `dev`.

## What Gets Provisioned

- Docker Engine
- Docker Compose plugin
- a dedicated deploy user (`circle` by default)
- `/opt/circle.v1` with `releases/`, `shared/`, and `current` layout
- UFW rules for `22`, `3000`, and `3001`
- GitHub Actions driven release uploads over SSH

The recurring deploy path does not require Node.js or pnpm on the VPS.

## Required GitHub Secrets

Create these repository secrets before the first deploy:

- `DEV_VPS_HOST`
- `DEV_VPS_KNOWN_HOSTS`
- `DEV_VPS_PORT`
- `DEV_VPS_SSH_USER`
- `DEV_VPS_SSH_KEY`
- `DEV_VPS_ENV_FILE`

Optional when you do not use the default app root:

- `DEV_VPS_APP_ROOT`

`DEV_VPS_ENV_FILE` must contain the full multiline `.env.vps.dev` content for the server. Use `.env.vps.dev.example` as the checked-in shape, then replace every `change-me` value before storing it in GitHub secrets.

## Bootstrap Command

Run this once on a clean Ubuntu host:

```bash
scp scripts/vps-dev-bootstrap.sh root@<host>:/root/
ssh root@<host> 'chmod +x /root/vps-dev-bootstrap.sh && /root/vps-dev-bootstrap.sh'
```

If you want a different deploy user or ports:

```bash
ssh root@<host> 'DEPLOY_USER=circle APP_ROOT=/opt/circle.v1 SSH_PORT=22 API_PORT=3001 ADMIN_PORT=3000 /root/vps-dev-bootstrap.sh'
```

## Recommended First-Time Key Wiring

1. Generate a dedicated deploy key pair.
2. Append the public key to `/home/circle/.ssh/authorized_keys` on the VPS.
3. Capture the VPS host keys into `DEV_VPS_KNOWN_HOSTS`.
4. Store the private key in the `DEV_VPS_SSH_KEY` repository secret.
5. Set `DEV_VPS_SSH_USER=circle`.

The repository workflow at `.github/workflows/dev-vps-deploy.yml` will then:

1. validate the workspace on every push to `dev`
2. upload a release tarball and env file to the VPS
3. switch `/opt/circle.v1/current` to the new release
4. run `scripts/vps-dev-deploy.sh`
5. fan out into the mobile QA lane:
   - JS-safe mobile commits publish an OTA update to channel `qa`
   - native-affecting mobile commits trigger a fresh iOS `qa` TestFlight build
6. keep only the newest three releases

## Runtime URLs

Without a domain or reverse proxy, the default dev URLs are:

- `http://<host>:3001` for the API
- `http://<host>:3000` for the admin

For the iPhone QA lane that consumes this API, see [docs/mobile-dev-cicd.md](./mobile-dev-cicd.md).

## HTTPS, Real Mux Webhooks, And AI Moderation

The baseline dev stack works without Mux credentials and falls back to the stub upload provider.

If you need real Mux uploads and live AI moderation on this VPS, you still need:

1. a DNS name pointed at the VPS
2. HTTPS termination for the public API host
3. `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, and `MUX_WEBHOOK_SECRET` in `DEV_VPS_ENV_FILE`
4. Mux configured to call `https://<api-host>/v1/webhooks/mux`
5. `OPENAI_API_KEY` in `DEV_VPS_ENV_FILE`

Those are follow-up steps on top of the dev CI/CD path, not blockers for the baseline stack.

After deploying those secrets, verify the admin-only readiness surface:

```bash
curl -sS \
  -H "x-circle-admin-secret: $ADMIN_SESSION_SECRET" \
  -H "x-circle-admin-actor: ops@circle.local" \
  https://<api-host>/v1/moderation/readiness
```

The target state for product-ready dev QA is `status: "ready"`,
`uploadProvider: "mux"`, and no `blockers`.

For the full private-beta gate, run:

```bash
pnpm smoke:product-ready
```

Use `pnpm smoke:product-ready -- --allow-blocked` only when you are intentionally
capturing evidence from a known-blocked shared dev stack.

Before a TestFlight QA handoff, also run the mutating acceptance probes against
the deployed dev stack:

```bash
pnpm smoke:product-ready -- --allow-blocked --exercise-ugc-controls
pnpm smoke:product-ready -- --allow-blocked --exercise-upload-shadow
```

`--exercise-upload-shadow` uses the stub upload provider unless
`CIRCLE_SMOKE_UPLOAD_FILE` points at a real safe clip for a Mux direct-upload
environment.
