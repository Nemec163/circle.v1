---

# Circle v1 MVP — Architecture & Scalability Audit

**Date:** 2026-04-10 | **Scope:** Full monorepo (API, Worker, Mobile, Admin, Packages) | **Mode:** Read-only

---

## Executive Summary

The codebase is a well-structured MVP with clean separation of concerns: Fastify API + BullMQ worker + Expo mobile + Next.js admin, tied together by shared Zod contracts and a typed API client. The upload lifecycle state machine is thoughtful, transactions are used correctly, and Mux delegation avoids building a custom video pipeline.

However, **the system was built for a single-instance private beta** and has several issues that will compound quickly past a handful of concurrent users. The most urgent problems fall into three categories:

1. **Security gaps** that are exploitable today (admin auth bypass, unauthenticated endpoint, no rate limiting)
2. **Database performance** — almost zero indexes on hot query paths
3. **Mobile memory safety** — unbounded video player instances will OOM on longer sessions

---

## Findings by Severity

### CRITICAL (5 findings — fix before any external deployment)

| # | Area | Issue | Location |
|---|------|-------|----------|
| C1 | **Security** | Admin stub auth sets cookie to raw user input; middleware only checks cookie *exists* — anyone can forge admin access | `admin/app/api/auth/stub/route.ts:14-28`, `admin/middleware.ts:20-23` |
| C2 | **Security** | `PUT /:id/stub-upload` has zero authentication — any UUID guess advances upload state | `api/src/routes/uploads.ts:27-37` |
| C3 | **Database** | Only 2 indexes in the entire schema (token_hash + notification dedupe). Every hot query path does sequential scans | `api/src/db/schema.ts` |
| C4 | **Mobile** | FlatList renders unbounded video players, never releases off-screen. 50 feed items = 50 live decoders = OOM | `mobile/src/components/feed-card.tsx:93`, `mobile/src/hooks/use-feed-queue.ts:62-63` |
| C5 | **Mobile** | Duplicate `useEffect` both call `player.play()` on mount — race condition causing frame drops | `mobile/src/components/feed-card.tsx:95-102` and `:130-138` |

### HIGH (8 findings)

| # | Area | Issue | Location |
|---|------|-------|----------|
| H1 | **Security** | No rate limiting on any endpoint. Session creation is unbounded — DB exhaustion trivial | `api/src/app.ts` (zero mentions of rate-limit) |
| H2 | **Security** | Admin secret compared with `!==` (timing-vulnerable). Default value is `'circle-admin-stub-secret'` | `api/src/lib/auth.ts:86`, `config/src/index.ts:51` |
| H3 | **Security** | No security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options) | `api/src/app.ts` |
| H4 | **API** | Feed service creates a second unmanaged DB pool (20 connections total). Single query failure permanently disables DB inventory with no recovery | `api/src/services/feed-service.ts:189-237` |
| H5 | **API** | Unbounded in-memory Maps (`seenBySession`, `lastServedBySession`) — memory leak when Redis is unavailable | `api/src/services/feed-service.ts:246-247` |
| H6 | **API** | Webhook upload resolution uses non-deterministic OR query across 3 unindexed columns + `LIMIT 1` without `ORDER BY` | `api/src/services/upload-service.ts:1363-1365` |
| H7 | **Mobile** | Feed loads items sequentially (N+1 pattern) — 3-9 round trips for initial load. No batch endpoint exists | `mobile/src/hooks/use-feed-queue.ts:97-112` |
| H8 | **Mobile** | Global `retry: false` on React Query — single transient 503 kills the request permanently. No `onlineManager`/`focusManager` integration | `mobile/src/providers/app-providers.tsx:28-34` |

### MEDIUM (10 findings)

| # | Area | Issue |
|---|------|-------|
| M1 | **Security** | Sessions never expire — leaked token grants indefinite access |
| M2 | **Security** | Error handler leaks internal error messages (DB errors, stack traces) to clients |
| M3 | **Security** | Admin cookie always `secure: false`, open redirect via unvalidated `next` param |
| M4 | **Security** | IDOR risk — `PUT /notifications/:id/read` doesn't verify notification ownership |
| M5 | **API** | Connection pool `max: 10` hardcoded. 3 API replicas + 2 workers = 80 connections, exceeding typical PG `max_connections` |
| M6 | **API** | No request body/params validation via Fastify schemas. Raw type assertions everywhere |
| M7 | **API** | Unbounded queries: `listActiveSessionIds` (full table scan), `listForSession` notifications (no LIMIT) |
| M8 | **API** | `withTransaction`, `selectUploadRow`, and lifecycle constants duplicated between API and Worker — divergence risk |
| M9 | **Mobile** | Feed deduplication only checks last item, not full history. Small content pool = frequent duplicates |
| M10 | **Mobile** | `keyExtractor` includes index (`${item.id}:${index}`) — defeats React reconciliation on re-order |

### LOW (6 findings)

| # | Area | Issue |
|---|------|-------|
| L1 | Worker has no graceful shutdown (SIGTERM/SIGINT) — in-flight jobs abandoned, DB connections leak |
| L2 | Redis errors silently swallowed: `redis.on('error', () => undefined)` — zero observability |
| L3 | Manual CORS implementation misses `Access-Control-Max-Age` — every cross-origin request triggers preflight |
| L4 | No `updatedAt` trigger — relies on application always remembering to set it |
| L5 | `console.info` used for video telemetry in production — no structured metrics pipeline |
| L6 | Bundle identifier still `com.anonymous.circle-mobile` — blocks TestFlight/App Store |

---

## OWASP Top 10 Scorecard

| Category | Status | Key Gap |
|----------|--------|---------|
| A01 Broken Access Control | **FAIL** | Unauthenticated endpoint, admin bypass, IDOR |
| A02 Cryptographic Failures | **WARN** | Timing-unsafe comparison, insecure cookie |
| A03 Injection | **PASS** | All SQL parameterized via Drizzle |
| A04 Insecure Design | **WARN** | Unbounded sessions, no expiry |
| A05 Security Misconfiguration | **FAIL** | No rate limiting, no security headers, default secrets |
| A06 Vulnerable Components | **WARN** | 1 high + 1 moderate dependency advisory |
| A07 Auth Failures | **FAIL** | Stub auth bypass, timing leak, no session expiry |
| A08 Integrity Failures | **PASS** | Mux webhooks verified with HMAC-SHA256 + timing-safe |
| A09 Logging Failures | **WARN** | Error messages leaked, Redis errors swallowed |
| A10 SSRF | **PASS** | No user-supplied URLs in server-side requests |

---

## Architecture Strengths (what's done well)

- **Contracts-first API design** — Zod schemas in `@circle/contracts` are the single source of truth for both client and server. This is the right pattern.
- **Upload lifecycle state machine** — well-defined states with proper transaction boundaries and reconciliation. The recovery bootstrap (scan + re-enqueue every 5 min) is resilient.
- **Mux delegation** — avoids building custom transcoding/CDN. Direct upload to Mux, webhook-driven state transitions.
- **Monorepo with clean boundaries** — no circular dependencies, each package has a clear purpose, workspace references are explicit.
- **Feature flags via runtime config** — toggles for uploads, feed, notifications, reporting. Good for gradual rollout.
- **Testing** — 45 test files with meaningful coverage of the upload lifecycle, worker reconciliation, and state machine transitions.

---

## Top 10 Prioritized Recommendations

| Priority | Item | Effort | Impact |
|----------|------|--------|--------|
| **1** | Fix admin auth: signed cookies, block stub mode in prod, startup guard | 1 day | Closes C1, C2, M3 |
| **2** | Add database indexes on all FK and query columns | 2 hours | Closes C3 — single biggest perf win |
| **3** | Add `@fastify/rate-limit` with per-route overrides | 2 hours | Closes H1 |
| **4** | FlatList perf props + video player pool (max 3 concurrent) | 1-2 days | Closes C4, C5, M10 |
| **5** | Timing-safe admin secret + reject default value in prod | 30 min | Closes H2 |
| **6** | Add `@fastify/helmet` for security headers | 30 min | Closes H3 |
| **7** | Inject shared DB pool into feed service, add time-based retry | 2 hours | Closes H4, H5 |
| **8** | Add batch feed endpoint (`/v1/feed/next?count=N`) | Half day | Closes H7 |
| **9** | React Query `onlineManager` + `focusManager` + `retry: 2` for GETs | 1 hour | Closes H8 |
| **10** | Graceful shutdown handlers for worker + session expiry + pagination on unbounded queries | Half day | Closes L1, M1, M7 |

---

## Horizontal Scaling Readiness

| Component | Ready? | Bottleneck |
|-----------|--------|------------|
| API (Fastify) | Almost | Fix: pool sizing via env, eliminate duplicate pool, add indexes |
| Worker (BullMQ) | Yes | BullMQ natively supports multiple worker instances. Fix: graceful shutdown |
| PostgreSQL | No | Fix: add indexes, introduce PgBouncer at 3+ replicas, make pool size configurable |
| Redis | Yes | Single-instance Redis sufficient for current queue volume |
| Mobile | N/A | Client-side, not horizontally scaled |
| Admin | Yes | Stateless Next.js, horizontally scalable behind load balancer |

---

## Bottom Line

For a private beta, this is solid engineering with the right technology choices (Fastify, Drizzle, BullMQ, Expo, Mux). The core domain logic (upload lifecycle, moderation, feed) is well thought out. The gaps are in **non-functional hardening**: security headers, rate limiting, auth robustness, database indexing, and mobile memory management. Items 1-6 in the recommendations table should be addressed before any external-facing deployment; items 7-10 before scaling past ~100 concurrent users.