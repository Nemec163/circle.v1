# VPS Dev CI/CD

This document covers the branch-driven dev deploy path for the single-VPS Circle stack.

It complements [docs/vps-development.md](./vps-development.md):

- `docs/vps-development.md` explains the supported single-box app layout.
- This document explains how to bootstrap the actual server and wire GitHub Actions to auto-deploy `dev`.

## What Gets Provisioned

- Docker Engine
- Docker Compose plugin
- Caddy reverse proxy for `80/443`
- a dedicated deploy user (`circle` by default)
- `/opt/circle.v1` with `releases/`, `shared/`, and `current` layout
- UFW rules for `22`, `80`, and `443`
- GitHub Actions driven release uploads over SSH

The recurring deploy path does not require Node.js or pnpm on the VPS.
The app containers should stay loopback-only and sit behind the reverse proxy.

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

`DEV_VPS_ENV_FILE` must contain the full multiline `.env.vps.dev` content for the server.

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
5. keep only the newest three releases

## Runtime URLs

Without a domain or reverse proxy, the default dev URLs are:

- `http://<host>:3001` for the API
- `http://<host>:3000` for the admin

Best-practice dev ingress is:

- `https://<admin-host>` for admin
- `https://<api-host>` for API
- no public exposure of raw `3000/3001`
- admin protected by reverse-proxy auth plus the app's own admin session gate

## HTTPS And Real Mux Webhooks

The baseline dev stack works without Mux credentials and falls back to the stub upload provider.

If you need real Mux uploads on this VPS, you still need:

1. a DNS name pointed at the VPS
2. HTTPS termination for the public API host
3. `MUX_TOKEN_ID`, `MUX_TOKEN_SECRET`, and `MUX_WEBHOOK_SECRET` in `DEV_VPS_ENV_FILE`
4. Mux configured to call `https://<api-host>/v1/webhooks/mux`

Those are follow-up steps on top of the dev CI/CD path, not blockers for the baseline stack.
