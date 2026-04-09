# Moderation Ownership Model

Status: chosen default for private beta  
Last updated: 2026-04-10

This document records the minimum operational ownership model required to run a
private beta without pretending moderation is "someone else's future problem."

## 1. Roles

- `Moderator`: reviews uploads, clears routine queue items, and handles standard reports.
- `Admin`: owns incident escalation, session bans in high-risk cases, runtime config changes, and invite/pause decisions.

## 2. Who Reviews

- Primary reviewers: founding team moderator rotation.
- Escalation owner: admin on-call rotation from the founding team.

This is intentionally small for private beta. Public launch requires a broader
staffing model and a formal SLA.

## 3. Coverage Window

- Primary staffed moderation window: 09:00-21:00 US Eastern, every day while external beta invites are active.
- Queue target during staffed window: new uploads reviewed within 4 hours.

## 4. Nights And Weekends Plan

- Outside the staffed window, uploads remain `Under review` unless already approved.
- Routine uploads are not force-published overnight.
- P0 incidents are escalated immediately to the admin on-call.
- If no admin can respond to a P0 incident, use runtime config to pause uploads for the next window.

## 5. Operational Rules

- A moderator may approve, hide, or reject.
- A moderator may ban a session when there is repeat abuse or a clear P0/P1 safety issue.
- All hide, reject, and ban actions must remain in the moderation audit log.
- If queue backlog grows beyond what the team can safely review, pause new invites before relaxing moderation standards.

## 6. Release Gate

External invites must not be opened unless all of the following are true:

- the staffed moderation window is active for the upcoming beta period
- the admin on-call is known for that period
- the seed content owner has signed off the starting inventory
- the support contact path is being monitored

## 7. Review Cadence

- Reconfirm rotation ownership before each new beta wave.
- Replace this document when a named operations owner or a dedicated moderator team exists.
