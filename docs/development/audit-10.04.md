# Circle v1 MVP — Архитектурный аудит (2026-04-10)

## Общая оценка

Для MVP это **сильная кодовая база**: monorepo с pnpm, end-to-end TypeScript, Zod-валидация на границах, factory DI, advisory-lock миграции, продуманная upload lifecycle с cleanup policies. Стек актуален на 2026 год (Fastify 5, Expo 55, React 19, Drizzle, BullMQ).

Однако есть **3 критических** и **11 высоких** проблем, которые блокируют горизонтальное масштабирование и надёжность в production.

---

## CRITICAL (блокеры для production)

### 1. In-memory rate limiter — не работает при >1 реплике
`app.ts:193-260` — `Map<string, RateLimitState>` в памяти процесса. С 2 репликами за балансером атакующий получает x2 лимит. Pruning O(n) на каждый запрос.
**Fix:** Redis sliding window (`INCR`+`EXPIRE`), Redis уже в стеке.

### 2. Video player memory leak на мобайле
`feed-card.tsx:87-103` — `useVideoPlayer` создаёт native player, но на unmount нет `player.release()`. При скролле ленты AVPlayer/ExoPlayer копятся → OOM crash.
**Fix:** `return () => { player.release?.(); }` в cleanup effect.

### 3. Нет React Error Boundary — белый экран при любом render exception
Ноль `ErrorBoundary` во всём мобильном приложении. Malformed feed data → crash без recovery UI.
**Fix:** `Sentry.ErrorBoundary` в `_layout.tsx`, fallback UI с retry.

---

## HIGH (нужно до private beta)

| # | Проблема | Файл | Fix effort |
|---|----------|------|------------|
| 4 | `removeOnFail: true` — failed jobs удаляются без следа, upload orphaning | `worker.ts:338`, `upload-jobs.ts:129` | Low |
| 5 | Нет graceful shutdown на API (нет SIGTERM handler) | `server.ts` (25 строк, no signal) | Low |
| 6 | Нет readiness probe (health check не проверяет DB/Redis) | `routes/index.ts:15-19` | Low |
| 7 | Worker без concurrency/lockDuration/maxStalledCount | `worker.ts:106-157` | Low |
| 8 | Upload service — 45KB монолит с дублированием логики in-memory vs Postgres | `upload-service.ts:133-900` | High |
| 9 | Нет cleanup для device_session и notification таблиц — unbounded growth | `schema.ts:64-86, 194-225` | Medium |
| 10 | Нет fetch timeout в API client — запрос может висеть вечно на мобайле | `api-client/src/index.ts:145` | Low |
| 11 | Нет resumable upload — при обрыве весь файл заново | `direct-upload.ts:18-45` | High |
| 12 | FeedCard не мемоизирован — re-render каскад при скролле | `feed-card.tsx:19` | Low |
| 13 | Accessibility: 7 из 9 экранов без a11y аннотаций | feed, notifications, uploads, etc. | Medium |
| 14 | Sentry `tracesSampleRate: 0` везде — нет performance мониторинга | `sentry.ts:16-17` (API + mobile) | Low |

---

## MEDIUM (до public launch)

| # | Проблема | Контекст |
|---|----------|----------|
| 15 | Нет cursor-based pagination на feed/uploads/notifications | Всё capped или unbounded |
| 16 | `useFeedQueue` обходит TanStack Query — нет cache/reconnect/devtools | `use-feed-queue.ts:1-147` |
| 17 | Shared upload-persistence — не пакет, а relative import `../../../shared/` | `upload-service.ts:22` |
| 18 | Multiple Redis connections без pooling стратегии | Feed + BullMQ + queue scheduling |
| 19 | Нет Dead Letter Queue для failed jobs | `removeOnFail: true` |
| 20 | Recovery scan без LIMIT — сканирует все uploads | `worker.ts:250-275` |
| 21 | Zustand store без persist middleware — ручная гидрация хрупкая | `mobile-shell-store.ts`, `app-providers.tsx:53-114` |
| 22 | Шрифт Inter объявлен в tokens но не загружен через expo-font | `design-tokens:25`, нигде нет `useFonts` |
| 23 | Worker ошибки идут в console.error, не в Sentry | `worker.ts:71` |
| 24 | Mux credentials default to "" без production guard | `config/src/index.ts:49-51` |
| 25 | Push token не обновляется при ротации Expo token | `use-register-push-token.ts` |
| 26 | `response.json()` crash на non-JSON ответах (502 HTML) | `api-client/src/index.ts:158` |
| 27 | Нет Dockerfile — deployment не воспроизводим | Glob: zero results |
| 28 | Нет метрик/трacing (OpenTelemetry, Prometheus) | Весь проект |
| 29 | Нет body preloading для следующего видео в ленте | `prefetchDepth: 1` в config, но player не использует |

---

## LOW (tech debt, не блокирует)

- Нет `+not-found.tsx` для неизвестных deep links
- `bottom-nav` использует Unicode glyphs вместо SVG icons
- `useUploadsList` поллит каждые 2с даже когда всё в terminal state
- Duplicate color aliases в design tokens
- No CORS credentials header (укусит при admin cross-origin)
- Сессии 30 дней без ротации

---

## Что сделано хорошо

| Аспект | Детали |
|--------|--------|
| Type safety | End-to-end TypeScript + Zod на API boundaries + typed contracts |
| DB schema | Proper FK constraints, cascades, composite indexes, UUID PKs |
| Migration safety | `pg_advisory_lock`, CI validation |
| Upload lifecycle | State machine with comprehensive cleanup policies and retention |
| Auth | SHA-256 token hashing, timing-safe admin comparison, prod startup guard |
| Error envelopes | Consistent shape with requestId tracing |
| Worker shutdown | Graceful with signal handlers and connection drain |
| Job dedup | Deterministic job IDs prevent duplicate recovery jobs |
| Config | Zod-validated env with `booleanish`/`numberish` helpers |
| Monorepo boundaries | Clean package separation (contracts, config, api-client, design-tokens) |

---

## Scalability Roadmap (рекомендуемый порядок)

```
Phase 1 — Before private beta (days)
├── Redis rate limiter (CRITICAL)
├── player.release() on unmount (CRITICAL)
├── Error boundaries (CRITICAL)
├── SIGTERM handler on API server (HIGH, 10 lines)
├── Worker concurrency + lockDuration config (HIGH, 10 lines)
├── removeOnFail: { count: 1000 } (HIGH, 1 line each)
├── Readiness probe with DB/Redis check (HIGH)
├── React.memo on FeedCard (HIGH, 1 line)
├── AbortController timeout on fetch transport (HIGH)
└── Sentry tracesSampleRate: 0.1 (HIGH, 1 line each)

Phase 2 — Before public launch (weeks)
├── Session + notification table cleanup jobs
├── Cursor-based pagination on all list endpoints
├── Migrate useFeedQueue to useInfiniteQuery
├── Dead letter queue setup
├── Dockerfile + container build
├── OpenTelemetry + /metrics endpoint
├── Separate Redis instances (queue vs cache)
├── Zustand persist middleware
└── Load Inter font via expo-font

Phase 3 — Scale preparation (post-launch)
├── Resumable uploads (tus protocol)
├── Notification table partitioning
├── Feed ranking/scoring with materialized sort key
├── Read replica for feed queries
└── Edge rate limiting (Cloudflare/AWS WAF)
```