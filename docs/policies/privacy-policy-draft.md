# Privacy Policy Draft

Status: beta text published from the dev API host
Last updated: 2026-06-10

Dev/public beta URL: `https://api.circle.nemec.app/privacy`

## 1. Overview

Circle is a short-video application. This draft explains what data Circle
processes, why it is processed, how long it is kept, and how users can request
help or deletion.

## 2. Data We Process

Circle may process:

- account/session identifiers and token hashes
- device and app information needed to operate the service
- uploaded videos, thumbnails, and related moderation state
- push notification tokens
- basic operational telemetry and error reports
- reports, moderation audit logs, and support communications

## 3. Why We Process It

Circle processes data to:

- operate the feed and upload flows
- prevent abuse and moderate harmful content
- deliver notifications requested by the user
- debug crashes and service failures
- respond to support and privacy requests

## 4. Service Providers

Circle may rely on infrastructure and delivery providers for:

- video upload, processing, and playback
- app distribution and push delivery
- database, queue, hosting, and monitoring infrastructure

Providers should receive only the data required to perform the service.

## 5. Retention

- account/session data is retained only as long as needed for service operation, abuse prevention, and legal obligations
- uploaded videos and related metadata may be retained while needed for the product, moderation, dispute handling, or lawful requests
- in-app account deletion removes the account, linked sessions, push tokens, notifications, and uploaded videos from product surfaces; provider asset deletion and final local hard-delete follow the worker retention cleanup path
- rejected, failed, hidden, or stale data should be cleaned up according to product retention rules and legal needs
- audit logs and abuse-prevention records may be kept longer when required for safety or compliance

## 6. User Controls

Users should be able to:

- request support
- report harmful content
- understand whether an upload is under review, published, or rejected
- sign out of the current session or delete a signed-in account from Settings

## 7. Children

Circle is not intended for children under the applicable minimum age for the
release market. Content involving exploitation or sexualized minor content is
prohibited and escalated immediately.

## 8. International And Legal Requests

If users in the EU, UK, or similar jurisdictions are in scope, Circle should
handle privacy rights and lawful-basis documentation from day 1 rather than as
a later enterprise add-on.

## 9. Contact

Support and privacy requests during beta go to `support@circle.app`.
