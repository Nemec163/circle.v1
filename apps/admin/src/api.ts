import 'server-only';

import type {
  BroadcastNotificationRequest,
  BroadcastNotificationResponse,
  Config,
  FeedHealth,
  ModerationAction,
  ModerationQueue,
  RuntimeConfigPatch,
} from '@circle/contracts';

const DEFAULT_API_BASE_URL = 'http://localhost:3001';
const adminSecretHeader = 'x-circle-admin-secret';
const adminActorHeader = 'x-circle-admin-actor';
const unsafeAdminSecrets = new Set([
  '',
  'change-me',
  'circle-admin-stub-secret',
]);

export async function getModerationQueue(
  actorId: string,
): Promise<ModerationQueue> {
  return adminRequest('/v1/moderation/queue', {
    actorId,
    method: 'GET',
  });
}

export async function getFeedHealth(actorId: string): Promise<FeedHealth> {
  return adminRequest('/v1/moderation/feed-health', {
    actorId,
    method: 'GET',
  });
}

export async function moderateUpload(params: {
  action: ModerationAction;
  actorId: string;
  uploadId: string;
}) {
  return adminRequest(`/v1/moderation/uploads/${params.uploadId}/action`, {
    actorId: params.actorId,
    body: {
      action: params.action,
    },
    method: 'POST',
  });
}

export async function banSession(params: {
  actorId: string;
  sessionId: string;
}) {
  return adminRequest(`/v1/moderation/sessions/${params.sessionId}/ban`, {
    actorId: params.actorId,
    method: 'POST',
  });
}

export async function getRuntimeConfig(actorId: string): Promise<Config> {
  return adminRequest('/v1/config', {
    actorId,
    method: 'GET',
  });
}

export async function updateRuntimeConfig(params: {
  actorId: string;
  patch: RuntimeConfigPatch;
}): Promise<Config> {
  return adminRequest('/v1/config', {
    actorId: params.actorId,
    body: params.patch,
    method: 'PATCH',
  });
}

export async function broadcastProductUpdate(params: {
  actorId: string;
  payload: BroadcastNotificationRequest;
}): Promise<BroadcastNotificationResponse> {
  return adminRequest('/v1/notifications/broadcast', {
    actorId: params.actorId,
    body: params.payload,
    method: 'POST',
  });
}

async function adminRequest<T>(
  path: string,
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
    throw new Error(
      parseErrorMessage(payload) ??
        `Admin request failed with status ${response.status}.`,
    );
  }

  return payload as T;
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

export function getAdminApiBaseUrl() {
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
