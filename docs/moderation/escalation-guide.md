# Moderator Escalation Guide

Status: private-beta operational guide  
Last updated: 2026-04-10

Use this document when a moderator is unsure whether to approve, hide, reject,
or ban a session. The goal is consistent action, fast queue movement, and clear
handoffs for high-risk cases.

## 1. Default Review Order

Review in this order:

1. newest uploads with open reports
2. newest uploads waiting for first decision
3. repeat-offender sessions
4. older queue backlog

## 2. Severity Levels

### P0 Immediate Escalation

Treat the following as P0:

- child sexual abuse material or sexualized minor content
- credible violent threats
- doxxing or exposed private data
- clear extortion, blackmail, or coercion
- content that suggests imminent real-world harm

Required action:

- hide or reject the upload immediately
- ban the session unless there is a strong reason not to
- preserve identifiers, audit context, and timestamps
- escalate to the admin on-call immediately
- do not restore visibility without admin sign-off

### P1 High-Risk Content

Treat the following as P1:

- graphic violence
- hate or targeted harassment
- impersonation used to deceive
- repeated abusive evasion after earlier actions

Required action:

- remove the clip from public visibility
- reject by default unless a temporary `hide` is needed for review
- ban the session if the behavior looks intentional or repeated
- escalate to admin on-call within the same staffed window

### P2 Standard Reject

Treat the following as P2:

- spam
- scams or low-quality repeated promo uploads
- non-graphic but clearly disallowed sexual content
- low-confidence harmful content that should stay out of the feed

Required action:

- reject the upload
- document the reason in the audit trail
- ban only if the account pattern is repeated or clearly malicious

### P3 Routine Approve Or Hide

Treat the following as P3:

- normal queue items with no safety issue
- ambiguous low-signal reports
- quality concerns that are not policy violations

Required action:

- approve if it is allowed
- use `hide` only when more review is needed during the same staffed window

## 3. How To Choose The Action

- Use `approve` when the clip is acceptable and ready for the public feed.
- Use `hide` when the clip needs temporary removal while the moderator or admin confirms context.
- Use `reject` when the clip should remain uploader-visible but must never enter the public feed.
- Use `ban session` only for repeated abuse, high-confidence malicious behavior, or P0/P1 safety cases.

## 4. Nights And Weekends

- If a routine item arrives outside staffed hours, leave it `Under review`.
- Do not approve uncertain content just to clear queue pressure.
- For P0 incidents, page the admin on-call immediately.
- If queue backlog becomes unhealthy, pause invites first; do not lower the moderation bar.

## 5. Escalation Handoff Template

When escalating to the admin on-call, include:

- upload ID
- session ID
- current moderator action taken
- risk level: P0, P1, P2, or P3
- short summary of why the content is risky
- whether the session appears to be part of a repeat-abuse pattern

## 6. Support And User Messaging

- Do not promise a publish time unless the queue owner has committed to it.
- Use status states already supported by the product: `Under review`, `Published`, and `Rejected`.
- Route appeals and beta feedback through the support channel defined in release operations.
