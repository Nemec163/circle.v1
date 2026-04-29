# Everything Is Down Runbook

Status: draft v1  
Last updated: 2026-04-10

Use this one-page runbook when Circle is broadly unavailable or clearly unsafe
to keep serving.

## 1. Trigger

Use this runbook when any of the following is true:

- API health is failing
- feed is empty for healthy sessions when inventory should exist
- uploads are failing broadly
- moderation/admin shell is unavailable
- Mux webhooks are not being processed
- Redis or Postgres failure is causing queue or feed collapse

## 2. First 10 Minutes

1. Confirm impact:
   - API `/health`
   - admin reachability
   - latest deploy status
   - database reachability
   - Redis reachability
2. Reduce blast radius:
   - disable uploads in runtime config if upload path is unhealthy
   - disable feed reads only if serving content is actively broken or unsafe
   - stop external invites if the issue affects first-user experience
3. Communicate:
   - post a short incident note in the internal team channel
   - log start time, suspected cause, and current mitigation

## 3. Triage Order

- Check the last deploy first.
- Check Postgres second.
- Check Redis and worker third.
- Check Mux webhook delivery and asset readiness fourth.
- Check external provider credentials and rate limits fifth.

## 4. Recovery Actions

### API Or Deploy Failure

- roll back to the last known good deploy
- verify `/health`
- re-test `/v1/config`, signed-in session creation, and `/v1/feed/next`

### Postgres Failure

- confirm provider incident vs app-level config break
- fail closed on write-heavy actions by disabling uploads if needed
- restore from provider recovery path if necessary
- rehearse restore steps against the latest staging branch after the incident

### Redis Or Worker Failure

- restart worker and Redis service
- verify upload reconciliation and stale cleanup queues are processing again
- accept temporary feed-pool rebuild and seen-set loss during beta

### Mux Or Webhook Failure

- verify webhook endpoint reachability and signature config
- replay failed webhooks if the provider supports it
- run upload reconciliation to converge statuses after recovery

## 5. Before Reopening

Do not reopen normal beta traffic until:

- API health is green
- feed returns playable content
- a new signed-in session can be created
- one upload can progress to a sane visible status
- admin moderation shell is reachable

## 6. Aftercare

- write a short incident summary
- record what was changed
- add any missing alarms, checks, or docs revealed by the incident
