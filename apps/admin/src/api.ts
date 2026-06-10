import 'server-only';

import type {
  BroadcastNotificationRequest,
  BroadcastNotificationResponse,
  Config,
  FeedHealth,
  ModerationReport,
  ModerationReportList,
  ModerationReadiness,
  AutoModerationOutcome,
  ModerationAction,
  ModerationCalibrationRunList,
  ModerationQueue,
  ModerationStats,
  ModerationUploadDetail,
  ReportStatus,
  ReportResolutionRequest,
  RuntimeConfigPatch,
  UploadLifecycleStatus,
} from '@circle/contracts';
import {
  BroadcastNotificationResponseSchema,
  ConfigSchema,
  FeedHealthSchema,
  ModerationReportListSchema,
  ModerationReportSchema,
  ModerationCalibrationRunListSchema,
  ModerationQueueItemSchema,
  ModerationQueueSchema,
  ModerationReadinessSchema,
  ModerationStatsSchema,
  ModerationUploadDetailSchema,
} from '@circle/contracts';

const DEFAULT_API_BASE_URL = 'http://localhost:3001';
const adminSecretHeader = 'x-circle-admin-secret';
const adminActorHeader = 'x-circle-admin-actor';
const unsafeAdminSecrets = new Set([
  '',
  'change-me',
  'circle-admin-stub-secret',
]);
const BanSessionResponseSchema = {
  parse(payload: unknown) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid ban-session response payload.');
    }

    const sessionId = (payload as { sessionId?: unknown }).sessionId;
    const banned = (payload as { banned?: unknown }).banned;

    if (typeof sessionId !== 'string' || typeof banned !== 'boolean') {
      throw new Error('Invalid ban-session response payload.');
    }

    return {
      banned,
      sessionId,
    };
  },
};

class AdminRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'AdminRequestError';
  }
}

export async function getModerationQueue(
  actorId: string,
  options: {
    cursor?: string | null;
    hasReports?: boolean;
    limit?: number;
    outcome?: AutoModerationOutcome | 'unscored' | null;
    search?: string | null;
    status?: UploadLifecycleStatus | null;
  } = {},
): Promise<ModerationQueue> {
  const searchParams = new URLSearchParams();

  searchParams.set('limit', String(options.limit ?? 25));

  if (options.cursor) {
    searchParams.set('cursor', options.cursor);
  }

  if (options.outcome) {
    searchParams.set('outcome', options.outcome);
  }

  if (options.hasReports !== undefined) {
    searchParams.set('hasReports', String(options.hasReports));
  }

  if (options.search?.trim()) {
    searchParams.set('search', options.search.trim());
  }

  if (options.status) {
    searchParams.set('status', options.status);
  }

  return adminRequest(
    `/v1/moderation/queue?${searchParams.toString()}`,
    ModerationQueueSchema,
    {
      actorId,
      method: 'GET',
    },
  );
}

export async function getModerationUploadDetail(
  actorId: string,
  uploadId: string,
): Promise<ModerationUploadDetail | null> {
  try {
    return await adminRequest(
      `/v1/moderation/uploads/${uploadId}`,
      ModerationUploadDetailSchema,
      {
        actorId,
        method: 'GET',
      },
    );
  } catch (error) {
    if (error instanceof AdminRequestError && error.status === 404) {
      return null;
    }

    throw error;
  }
}

export async function getFeedHealth(actorId: string): Promise<FeedHealth> {
  return adminRequest('/v1/moderation/feed-health', FeedHealthSchema, {
    actorId,
    method: 'GET',
  });
}

export async function getModerationStats(
  actorId: string,
  options: {
    days?: number;
  } = {},
): Promise<ModerationStats> {
  const searchParams = new URLSearchParams();

  searchParams.set('days', String(options.days ?? 30));

  return adminRequest(
    `/v1/moderation/stats?${searchParams.toString()}`,
    ModerationStatsSchema,
    {
      actorId,
      method: 'GET',
    },
  );
}

export async function getModerationCalibrationRuns(
  actorId: string,
  options: {
    cursor?: string | null;
    days?: number;
    limit?: number;
  } = {},
): Promise<ModerationCalibrationRunList> {
  const searchParams = new URLSearchParams();

  searchParams.set('days', String(options.days ?? 30));
  searchParams.set('limit', String(options.limit ?? 25));

  if (options.cursor) {
    searchParams.set('cursor', options.cursor);
  }

  return adminRequest(
    `/v1/moderation/calibration-runs?${searchParams.toString()}`,
    ModerationCalibrationRunListSchema,
    {
      actorId,
      method: 'GET',
    },
  );
}

export async function getModerationReadiness(
  actorId: string,
): Promise<ModerationReadiness> {
  return adminRequest('/v1/moderation/readiness', ModerationReadinessSchema, {
    actorId,
    method: 'GET',
  });
}

export async function listModerationReports(
  actorId: string,
  options: {
    cursor?: string | null;
    limit?: number;
    reason?: string | null;
    search?: string | null;
    status?: ReportStatus | null;
  } = {},
): Promise<ModerationReportList> {
  const searchParams = new URLSearchParams();

  searchParams.set('limit', String(options.limit ?? 50));

  if (options.cursor) {
    searchParams.set('cursor', options.cursor);
  }

  if (options.reason?.trim()) {
    searchParams.set('reason', options.reason.trim());
  }

  if (options.search?.trim()) {
    searchParams.set('search', options.search.trim());
  }

  if (options.status) {
    searchParams.set('status', options.status);
  }

  return adminRequest(
    `/v1/moderation/reports?${searchParams.toString()}`,
    ModerationReportListSchema,
    {
      actorId,
      method: 'GET',
    },
  );
}

export async function resolveModerationReport(params: {
  actorId: string;
  reportId: string;
  status: ReportResolutionRequest['status'];
}): Promise<ModerationReport> {
  return adminRequest(
    `/v1/moderation/reports/${params.reportId}/resolve`,
    ModerationReportSchema,
    {
      actorId: params.actorId,
      body: {
        status: params.status,
      },
      method: 'POST',
    },
  );
}

export async function moderateUpload(params: {
  action: ModerationAction;
  actorId: string;
  uploadId: string;
}) {
  return adminRequest(
    `/v1/moderation/uploads/${params.uploadId}/action`,
    ModerationQueueItemSchema,
    {
      actorId: params.actorId,
      body: {
        action: params.action,
      },
      method: 'POST',
    },
  );
}

export async function banSession(params: {
  actorId: string;
  sessionId: string;
}) {
  return adminRequest(
    `/v1/moderation/sessions/${params.sessionId}/ban`,
    BanSessionResponseSchema,
    {
      actorId: params.actorId,
      method: 'POST',
    },
  );
}

export async function getRuntimeConfig(actorId: string): Promise<Config> {
  return adminRequest('/v1/config', ConfigSchema, {
    actorId,
    method: 'GET',
  });
}

export async function updateRuntimeConfig(params: {
  actorId: string;
  patch: RuntimeConfigPatch;
}): Promise<Config> {
  return adminRequest('/v1/config', ConfigSchema, {
    actorId: params.actorId,
    body: params.patch,
    method: 'PATCH',
  });
}

export async function broadcastProductUpdate(params: {
  actorId: string;
  payload: BroadcastNotificationRequest;
}): Promise<BroadcastNotificationResponse> {
  return adminRequest(
    '/v1/notifications/broadcast',
    BroadcastNotificationResponseSchema,
    {
      actorId: params.actorId,
      body: params.payload,
      method: 'POST',
    },
  );
}

async function adminRequest<T>(
  path: string,
  schema: { parse: (payload: unknown) => T },
  options: {
    actorId: string;
    body?: unknown;
    method: 'GET' | 'PATCH' | 'POST';
  },
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method,
    cache: 'no-store',
    headers: {
      ...(options.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
      [adminActorHeader]: options.actorId,
      [adminSecretHeader]: getAdminSecret(),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const payload = (await response.json()) as unknown;

  if (!response.ok) {
    throw new AdminRequestError(
      parseErrorMessage(payload) ??
        `Admin request failed with status ${response.status}.`,
      response.status,
    );
  }

  return schema.parse(payload);
}

function getAdminSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';

  if (unsafeAdminSecrets.has(secret) || secret.length < 32) {
    throw new Error(
      'ADMIN_SESSION_SECRET is not configured with a safe non-default value for admin API calls.',
    );
  }

  return secret;
}

function getAdminApiBaseUrl() {
  return (
    process.env.ADMIN_API_BASE_URL ??
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    DEFAULT_API_BASE_URL
  );
}

function getApiBaseUrl() {
  return getAdminApiBaseUrl();
}

function parseErrorMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const error = (payload as { error?: unknown }).error;

  if (!error || typeof error !== 'object') {
    return null;
  }

  const message = (error as { message?: unknown }).message;

  return typeof message === 'string' && message.trim().length > 0
    ? message
    : null;
}
