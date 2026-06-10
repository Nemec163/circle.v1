import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import type { ApiEnv } from '@circle/config';
import type {
  ModerationReport,
  ModerationReportList,
  Report,
  ReportStatus,
} from '@circle/contracts';
import {
  type PgClient,
  withTransaction,
} from '@circle/shared/upload-persistence';

import type { RuntimeConfigService } from './runtime-config-service.js';

const DEFAULT_REPORT_LIMIT = 50;
const MAX_REPORT_LIMIT = 100;
const SEED_VIDEO_IDS = [
  '4b2d0f0b-71a1-4f1e-9fa8-27b741db0001',
  '4b2d0f0b-71a1-4f1e-9fa8-27b741db0002',
  '4b2d0f0b-71a1-4f1e-9fa8-27b741db0003',
] as const;
const STUB_PLAYBACK_URL =
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
const STUB_POSTER_URL =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80';

type ReportResolutionStatus = Extract<ReportStatus, 'resolved' | 'dismissed'>;

type ReportSubmissionInput = {
  sessionId: string;
  videoAssetId: string;
  reason: string;
  details?: string | undefined;
};

type ReportSubmissionResult = {
  created: boolean;
  report: Report;
};

type ListOpenReportsOptions = {
  cursor?: string | undefined;
  limit?: number | undefined;
  reason?: string | undefined;
  search?: string | undefined;
  status?: ReportStatus | undefined;
};

type ResolveReportInput = {
  actorId: string;
  status: ReportResolutionStatus;
};

type InMemoryReportVideoAsset = {
  deleted?: boolean | undefined;
  id: string;
  localObjectKey?: string | null | undefined;
  muxPlaybackId?: string | null | undefined;
  uploadId?: string | null | undefined;
};

type StoredReport = {
  createdAt: string;
  details: string | null;
  deviceSessionId: string | null;
  id: string;
  reason: string;
  status: ReportStatus;
  updatedAt: string;
  videoAssetId: string | null;
};

export type ReportAuditLogEntry = {
  action: string;
  actorId: string;
  createdAt: string;
  metadata: Record<string, unknown>;
  targetEntityId: string;
  targetEntityType: string;
};

export interface ReportService {
  listOpenReports(
    options?: ListOpenReportsOptions,
  ): Promise<ModerationReportList>;
  resolveReport(
    reportId: string,
    input: ResolveReportInput,
  ): Promise<ModerationReport | null>;
  submitReport(input: ReportSubmissionInput): Promise<ReportSubmissionResult>;
}

export type InMemoryReportService = ReportService & {
  getAuditLogs(): ReportAuditLogEntry[];
};

export class ReportServiceError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly statusCode: number;

  constructor(
    code: string,
    message: string,
    statusCode: number,
    retryable = false,
  ) {
    super(message);
    this.name = 'ReportServiceError';
    this.code = code;
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}

type ReportServiceOptions = {
  now?: () => Date;
  runtimeConfig: Pick<RuntimeConfigService, 'getConfig'>;
};

type InMemoryReportServiceOptions = ReportServiceOptions & {
  videoAssets?: InMemoryReportVideoAsset[];
};

type ReportRow = {
  created_at: Date | string;
  id: string;
  reason: string;
  status: ReportStatus;
  video_asset_id: string;
};

type ModerationReportRow = {
  created_at: Date | string;
  details: string | null;
  device_session_id: string | null;
  id: string;
  local_object_key: string | null;
  mux_playback_id: string | null;
  reason: string;
  status: ReportStatus;
  upload_id: string | null;
  video_asset_id: string | null;
};

type ReportCursor = {
  createdAt: string;
  id: string;
};

type PushSqlValue = (value: unknown) => string;

export function createSeedReportVideoAssets(
  env: Pick<
    ApiEnv,
    'SEED_VIDEO_ONE_URL' | 'SEED_VIDEO_TWO_URL' | 'SEED_VIDEO_THREE_URL'
  >,
): InMemoryReportVideoAsset[] {
  return [
    env.SEED_VIDEO_ONE_URL,
    env.SEED_VIDEO_TWO_URL,
    env.SEED_VIDEO_THREE_URL,
  ].flatMap((playbackUrl, index) =>
    playbackUrl
      ? [
          {
            id: SEED_VIDEO_IDS[index],
          },
        ]
      : [],
  );
}

export function createInMemoryReportService(
  options: InMemoryReportServiceOptions,
): InMemoryReportService {
  const now = options.now ?? (() => new Date());
  const videoAssets = new Map(
    (options.videoAssets ?? []).map((asset) => [asset.id, asset]),
  );
  const reports = new Map<string, StoredReport>();
  const auditLogs: ReportAuditLogEntry[] = [];

  return {
    getAuditLogs() {
      return [...auditLogs];
    },
    async listOpenReports(options = {}) {
      const cursor = parseReportCursor(options.cursor);
      const limit = normalizeReportLimit(options.limit);
      const reason = normalizeReportFilterValue(options.reason);
      const search = normalizeReportFilterValue(options.search)?.toLowerCase();
      const status = options.status ?? 'open';
      const ordered = [...reports.values()]
        .filter((report) => report.status === status)
        .filter((report) => !reason || report.reason === reason)
        .filter((report) => {
          if (!search) {
            return true;
          }

          const asset = report.videoAssetId
            ? videoAssets.get(report.videoAssetId)
            : null;

          return (asset?.uploadId ?? '').toLowerCase().includes(search);
        })
        .filter((report) => isBeforeCursor(report, cursor))
        .sort(compareReportsNewestFirst);
      const page = ordered.slice(0, limit);
      const hasNextPage = ordered.length > limit;

      return {
        items: page.map((report) =>
          toInMemoryModerationReport(
            report,
            report.videoAssetId ? videoAssets.get(report.videoAssetId) : null,
          ),
        ),
        nextCursor: hasNextPage
          ? encodeReportCursor(page[page.length - 1] ?? null)
          : null,
      };
    },
    async resolveReport(reportId, input) {
      const report = reports.get(reportId) ?? null;

      if (!report) {
        return null;
      }

      const previousStatus = report.status;
      const timestamp = now().toISOString();
      report.status = input.status;
      report.updatedAt = timestamp;
      auditLogs.push({
        action: `report_${input.status}`,
        actorId: input.actorId,
        createdAt: timestamp,
        metadata: {
          nextStatus: input.status,
          previousStatus,
          reportId,
          videoAssetId: report.videoAssetId,
        },
        targetEntityId: reportId,
        targetEntityType: 'report',
      });

      return toInMemoryModerationReport(
        report,
        report.videoAssetId ? videoAssets.get(report.videoAssetId) : null,
      );
    },
    async submitReport(input) {
      const reason = input.reason.trim();
      await assertReportReasonAllowed(options.runtimeConfig, reason);

      const asset = videoAssets.get(input.videoAssetId) ?? null;

      if (!asset || asset.deleted) {
        throw new ReportServiceError(
          'REPORT_VIDEO_NOT_FOUND',
          'Video asset was not found.',
          404,
        );
      }

      const existing = [...reports.values()].find(
        (report) =>
          report.deviceSessionId === input.sessionId &&
          report.videoAssetId === input.videoAssetId &&
          report.status === 'open',
      );

      if (existing) {
        return {
          created: false,
          report: toSubmissionReport(existing),
        };
      }

      const timestamp = now().toISOString();
      const report: StoredReport = {
        createdAt: timestamp,
        details: normalizeReportDetails(input.details),
        deviceSessionId: input.sessionId,
        id: randomUUID(),
        reason,
        status: 'open',
        updatedAt: timestamp,
        videoAssetId: input.videoAssetId,
      };
      reports.set(report.id, report);

      return {
        created: true,
        report: toSubmissionReport(report),
      };
    },
  };
}

export function createPostgresReportService(
  pool: Pool,
  options: ReportServiceOptions,
): ReportService {
  const now = options.now ?? (() => new Date());

  return {
    async listOpenReports(options = {}) {
      const cursor = parseReportCursor(options.cursor);
      const limit = normalizeReportLimit(options.limit);
      const values: unknown[] = [];
      const pushValue = (value: unknown) => {
        values.push(value);

        return `$${values.length}`;
      };
      const limitParameter = pushValue(limit + 1);
      const statusParameter = pushValue(options.status ?? 'open');
      const reasonClause = buildReportReasonClause(options.reason, pushValue);
      const searchClause = buildReportSearchClause(options.search, pushValue);
      const cursorClause = buildReportCursorClause(cursor, pushValue);

      const result = await pool.query<ModerationReportRow>(
        `
          select
            r.id,
            r.device_session_id,
            r.video_asset_id,
            r.reason,
            r.details,
            r.status,
            r.created_at,
            va.upload_intent_id as upload_id,
            va.mux_playback_id,
            ui.local_object_key
          from report r
          left join video_asset va on va.id = r.video_asset_id
          left join upload_intent ui on ui.id = va.upload_intent_id
          where r.status = ${statusParameter}::report_status
          ${reasonClause}
          ${searchClause}
          ${cursorClause}
          order by r.created_at desc, r.id desc
          limit ${limitParameter}
        `,
        values,
      );
      const page = result.rows.slice(0, limit);

      return {
        items: page.map(toPersistedModerationReport),
        nextCursor:
          result.rows.length > limit
            ? encodeReportCursorFromRow(page[page.length - 1] ?? null)
            : null,
      };
    },
    async resolveReport(reportId, input) {
      return withTransaction(pool, async (client) => {
        const current = await selectModerationReport(client, reportId, true);

        if (!current) {
          return null;
        }

        const timestamp = now().toISOString();
        await client.query(
          `
            update report
            set
              status = $2::report_status,
              updated_at = $3::timestamptz
            where id = $1::uuid
          `,
          [reportId, input.status, timestamp],
        );
        await client.query(
          `
            insert into moderation_audit_log (
              actor_id,
              target_entity_type,
              target_entity_id,
              action,
              metadata,
              created_at
            )
            values ($1, 'report', $2, $3, $4::jsonb, $5::timestamptz)
          `,
          [
            input.actorId,
            reportId,
            `report_${input.status}`,
            JSON.stringify({
              nextStatus: input.status,
              previousStatus: current.status,
              reportId,
              videoAssetId: current.video_asset_id,
            }),
            timestamp,
          ],
        );

        const updated = await selectModerationReport(client, reportId, false);

        return updated ? toPersistedModerationReport(updated) : null;
      });
    },
    async submitReport(input) {
      const reason = input.reason.trim();
      await assertReportReasonAllowed(options.runtimeConfig, reason);

      return withTransaction(pool, async (client) => {
        const asset = await client.query<{ id: string }>(
          `
            select va.id
            from video_asset va
            left join video_visibility vv on vv.video_asset_id = va.id
            where va.id = $1::uuid
              and va.status <> 'deleted'
              and coalesce(vv.state, 'shadow') <> 'deleted'
            limit 1
            for update of va
          `,
          [input.videoAssetId],
        );

        if (!asset.rows[0]) {
          throw new ReportServiceError(
            'REPORT_VIDEO_NOT_FOUND',
            'Video asset was not found.',
            404,
          );
        }

        const existing = await client.query<ReportRow>(
          `
            select
              id,
              video_asset_id,
              reason,
              status,
              created_at
            from report
            where device_session_id = $1::uuid
              and video_asset_id = $2::uuid
              and status = 'open'
            order by created_at desc
            limit 1
          `,
          [input.sessionId, input.videoAssetId],
        );
        const existingReport = existing.rows[0];

        if (existingReport) {
          return {
            created: false,
            report: toPersistedSubmissionReport(existingReport),
          };
        }

        const timestamp = now().toISOString();
        const inserted = await client.query<ReportRow>(
          `
            insert into report (
              device_session_id,
              video_asset_id,
              reason,
              details,
              status,
              created_at,
              updated_at
            )
            values (
              $1::uuid,
              $2::uuid,
              $3,
              $4,
              'open',
              $5::timestamptz,
              $5::timestamptz
            )
            returning
              id,
              video_asset_id,
              reason,
              status,
              created_at
          `,
          [
            input.sessionId,
            input.videoAssetId,
            reason,
            normalizeReportDetails(input.details),
            timestamp,
          ],
        );

        return {
          created: true,
          report: toPersistedSubmissionReport(inserted.rows[0]),
        };
      });
    },
  };
}

async function assertReportReasonAllowed(
  runtimeConfig: Pick<RuntimeConfigService, 'getConfig'>,
  reason: string,
) {
  const config = await runtimeConfig.getConfig();

  if (!config.moderation.reportReasons.includes(reason)) {
    throw new ReportServiceError(
      'REPORT_REASON_INVALID',
      'Report reason is not supported.',
      400,
    );
  }
}

async function selectModerationReport(
  client: PgClient,
  reportId: string,
  forUpdate: boolean,
) {
  const result = await client.query<ModerationReportRow>(
    `
      select
        r.id,
        r.device_session_id,
        r.video_asset_id,
        r.reason,
        r.details,
        r.status,
        r.created_at,
        va.upload_intent_id as upload_id,
        va.mux_playback_id,
        ui.local_object_key
      from report r
      left join video_asset va on va.id = r.video_asset_id
      left join upload_intent ui on ui.id = va.upload_intent_id
      where r.id = $1::uuid
      limit 1
      ${forUpdate ? 'for update of r' : ''}
    `,
    [reportId],
  );

  return result.rows[0] ?? null;
}

function toSubmissionReport(report: StoredReport): Report {
  if (!report.videoAssetId) {
    throw new ReportServiceError(
      'REPORT_VIDEO_NOT_FOUND',
      'Video asset was not found.',
      404,
    );
  }

  return {
    id: report.id,
    videoAssetId: report.videoAssetId,
    reason: report.reason,
    status: report.status,
    createdAt: report.createdAt,
  };
}

function toPersistedSubmissionReport(row: ReportRow | undefined): Report {
  if (!row) {
    throw new ReportServiceError(
      'REPORT_CREATE_FAILED',
      'Report could not be created.',
      500,
      true,
    );
  }

  return {
    id: row.id,
    videoAssetId: row.video_asset_id,
    reason: row.reason,
    status: row.status,
    createdAt: toIsoString(row.created_at),
  };
}

function toInMemoryModerationReport(
  report: StoredReport,
  asset: InMemoryReportVideoAsset | null | undefined,
): ModerationReport {
  const playback = resolveReportPlayback({
    id: report.videoAssetId,
    localObjectKey: asset?.localObjectKey ?? null,
    muxPlaybackId: asset?.muxPlaybackId ?? null,
  });

  return {
    id: report.id,
    videoAssetId: report.videoAssetId,
    uploadId: asset?.uploadId ?? null,
    reporterSessionId: report.deviceSessionId,
    reason: report.reason,
    details: report.details,
    status: report.status,
    playbackId: playback.playbackId,
    playbackUrl: playback.playbackUrl,
    posterUrl: playback.posterUrl,
    createdAt: report.createdAt,
  };
}

function toPersistedModerationReport(
  row: ModerationReportRow,
): ModerationReport {
  const playback = resolveReportPlayback({
    id: row.video_asset_id,
    localObjectKey: row.local_object_key,
    muxPlaybackId: row.mux_playback_id,
  });

  return {
    id: row.id,
    videoAssetId: row.video_asset_id,
    uploadId: row.upload_id,
    reporterSessionId: row.device_session_id,
    reason: row.reason,
    details: row.details,
    status: row.status,
    playbackId: playback.playbackId,
    playbackUrl: playback.playbackUrl,
    posterUrl: playback.posterUrl,
    createdAt: toIsoString(row.created_at),
  };
}

function resolveReportPlayback(row: {
  id: string | null;
  localObjectKey: string | null;
  muxPlaybackId: string | null;
}) {
  if (row.muxPlaybackId) {
    return {
      playbackId: row.muxPlaybackId,
      playbackUrl: `https://stream.mux.com/${row.muxPlaybackId}.m3u8`,
      posterUrl: `https://image.mux.com/${row.muxPlaybackId}/thumbnail.jpg?time=1`,
    };
  }

  if (row.localObjectKey || row.id) {
    return {
      playbackId: row.id ? `stub-${row.id}` : null,
      playbackUrl: STUB_PLAYBACK_URL,
      posterUrl: STUB_POSTER_URL,
    };
  }

  return {
    playbackId: null,
    playbackUrl: null,
    posterUrl: null,
  };
}

function normalizeReportDetails(details: string | undefined) {
  const trimmed = details?.trim();

  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function normalizeReportFilterValue(value: string | undefined) {
  const trimmed = value?.trim();

  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function normalizeReportLimit(limit: number | undefined) {
  if (!limit) {
    return DEFAULT_REPORT_LIMIT;
  }

  return Math.max(1, Math.min(limit, MAX_REPORT_LIMIT));
}

function buildReportReasonClause(
  reason: string | undefined,
  pushValue: PushSqlValue,
) {
  const normalized = normalizeReportFilterValue(reason);

  if (!normalized) {
    return '';
  }

  return `and r.reason = ${pushValue(normalized)}`;
}

function buildReportSearchClause(
  search: string | undefined,
  pushValue: PushSqlValue,
) {
  const normalized = normalizeReportFilterValue(search)?.toLowerCase();

  if (!normalized) {
    return '';
  }

  const searchParameter = pushValue(normalized);

  return `
    and position(${searchParameter}::text in lower(coalesce(va.upload_intent_id::text, ''))) > 0
  `;
}

function buildReportCursorClause(
  cursor: ReportCursor | null,
  pushValue: PushSqlValue,
) {
  if (!cursor) {
    return '';
  }

  const createdAtParameter = pushValue(cursor.createdAt);
  const idParameter = pushValue(cursor.id);

  return `
    and (
      r.created_at < ${createdAtParameter}::timestamptz
      or (
        r.created_at = ${createdAtParameter}::timestamptz
        and r.id < ${idParameter}::uuid
      )
    )
  `;
}

function compareReportsNewestFirst(left: StoredReport, right: StoredReport) {
  const createdComparison = right.createdAt.localeCompare(left.createdAt);

  return createdComparison === 0
    ? right.id.localeCompare(left.id)
    : createdComparison;
}

function isBeforeCursor(report: StoredReport, cursor: ReportCursor | null) {
  if (!cursor) {
    return true;
  }

  if (report.createdAt < cursor.createdAt) {
    return true;
  }

  return report.createdAt === cursor.createdAt && report.id < cursor.id;
}

function encodeReportCursor(report: StoredReport | null) {
  if (!report) {
    return null;
  }

  return encodeReportCursorValue({
    createdAt: report.createdAt,
    id: report.id,
  });
}

function encodeReportCursorFromRow(row: ModerationReportRow | null) {
  if (!row) {
    return null;
  }

  return encodeReportCursorValue({
    createdAt: toIsoString(row.created_at),
    id: row.id,
  });
}

function encodeReportCursorValue(cursor: ReportCursor) {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function parseReportCursor(cursor: string | undefined) {
  if (!cursor) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as Partial<ReportCursor>;

    if (
      typeof parsed.createdAt === 'string' &&
      typeof parsed.id === 'string' &&
      parsed.createdAt.length > 0 &&
      parsed.id.length > 0
    ) {
      return {
        createdAt: parsed.createdAt,
        id: parsed.id,
      };
    }
  } catch {
    // Fall through to typed API error below.
  }

  throw new ReportServiceError(
    'REPORT_CURSOR_INVALID',
    'Report cursor is invalid.',
    400,
  );
}

function toIsoString(value: Date | string) {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
