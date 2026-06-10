import {
  AccountDeletionResponseSchema,
  ClaimSessionRequestSchema,
  ConfigSchema,
  ErrorEnvelopeSchema,
  FeedListResponseSchema,
  FeedResponseSchema,
  HideFeedCreatorResponseSchema,
  LoginEmailSessionRequestSchema,
  NotificationListSchema,
  NotificationSchema,
  PushTokenRegistrationResponseSchema,
  RegisterEmailSessionRequestSchema,
  ReportSchema,
  ReportSubmissionRequestSchema,
  SessionTokenResponseSchema,
  UploadIntentSchema,
  UploadIntentCreateRequestSchema,
  UploadListSchema,
  UploadPreflightRequestSchema,
  UploadPreflightResultSchema,
  UploadStatusSchema,
  type ClaimSessionRequest,
  type AccountDeletionResponse,
  type Config,
  type ErrorEnvelope,
  type FeedListResponse,
  type FeedResponse,
  type HideFeedCreatorResponse,
  type LoginEmailSessionRequest,
  type Notification,
  type NotificationList,
  type PushPlatform,
  type PushTokenRegistrationResponse,
  type RegisterEmailSessionRequest,
  type Report,
  type SessionTokenResponse,
  type UploadIntent,
  type UploadIntentCreateRequest,
  type UploadList,
  type UploadPreflightRequest,
  type UploadPreflightResult,
  type UploadStatus,
} from '@circle/contracts';
import type { ZodType } from 'zod';
import { z } from 'zod';

export type ApiRequest = {
  path: string;
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
};

export type ApiTransport = <T>(
  request: ApiRequest,
  schema: ZodType<T>,
) => Promise<T>;

export type CircleApiClientOptions = {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  getSessionToken?: () => string | null | undefined;
  transport?: ApiTransport;
};

export type FeedListRequestOptions = {
  focusUploadId?: string | null;
};

export type CircleApiClient = ReturnType<typeof createApiClient>;

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly envelope: ErrorEnvelope | null;

  constructor(
    message: string,
    status: number,
    envelope: ErrorEnvelope | null = null,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = envelope?.error.code;
    this.envelope = envelope;
  }
}

export function createApiClient(options: CircleApiClientOptions) {
  const transport = options.transport ?? createFetchTransport(options);

  const request = <T>(schema: ZodType<T>, req: ApiRequest) =>
    transport<T>(req, schema);

  const getFeedNext = () =>
    request(FeedResponseSchema, { path: '/v1/feed/next' });
  const getFeed = (options?: FeedListRequestOptions) =>
    request(FeedListResponseSchema, {
      path: buildFeedListPath(options),
    });

  return {
    deleteAccount(): Promise<AccountDeletionResponse> {
      return request(AccountDeletionResponseSchema, {
        path: '/v1/account',
        method: 'DELETE',
      });
    },
    deleteSession(): Promise<null> {
      return request(z.null(), {
        path: '/v1/session',
        method: 'DELETE',
      });
    },
    claimSession(body: ClaimSessionRequest): Promise<SessionTokenResponse> {
      return request(SessionTokenResponseSchema, {
        path: '/v1/session/claim',
        method: 'POST',
        body: ClaimSessionRequestSchema.parse(body),
      });
    },
    loginEmailSession(
      body: LoginEmailSessionRequest,
    ): Promise<SessionTokenResponse> {
      return request(SessionTokenResponseSchema, {
        path: '/v1/session/email/login',
        method: 'POST',
        body: LoginEmailSessionRequestSchema.parse(body),
      });
    },
    registerEmailSession(
      body: RegisterEmailSessionRequest,
    ): Promise<SessionTokenResponse> {
      return request(SessionTokenResponseSchema, {
        path: '/v1/session/email/register',
        method: 'POST',
        body: RegisterEmailSessionRequestSchema.parse(body),
      });
    },
    getConfig(): Promise<Config> {
      return request(ConfigSchema, { path: '/v1/config' });
    },
    getFeedNext(): Promise<FeedResponse> {
      return getFeedNext();
    },
    getFeed(options?: FeedListRequestOptions): Promise<FeedListResponse> {
      return getFeed(options);
    },
    getNextFeed(): Promise<FeedResponse> {
      return getFeedNext();
    },
    hideFeedCreator(creatorId: string): Promise<HideFeedCreatorResponse> {
      return request(HideFeedCreatorResponseSchema, {
        path: `/v1/feed/creators/${encodeURIComponent(creatorId)}/hide`,
        method: 'POST',
      });
    },
    createUploadIntent(
      body?: UploadIntentCreateRequest,
    ): Promise<UploadIntent> {
      return request(UploadIntentSchema, {
        path: '/v1/uploads',
        method: 'POST',
        body: UploadIntentCreateRequestSchema.parse(body ?? {}),
      });
    },
    preflightUpload(
      body: UploadPreflightRequest,
    ): Promise<UploadPreflightResult> {
      return request(UploadPreflightResultSchema, {
        path: '/v1/uploads/preflight',
        method: 'POST',
        body: UploadPreflightRequestSchema.parse(body),
      });
    },
    getUploadStatus(uploadId: string): Promise<UploadStatus> {
      return request(UploadStatusSchema, { path: `/v1/uploads/${uploadId}` });
    },
    listUploads(): Promise<UploadList> {
      return request(UploadListSchema, { path: '/v1/uploads' });
    },
    markUploadClientComplete(uploadId: string): Promise<UploadStatus> {
      return request(UploadStatusSchema, {
        path: `/v1/uploads/${uploadId}/client-complete`,
        method: 'POST',
      });
    },
    listNotifications(): Promise<NotificationList> {
      return request(NotificationListSchema, { path: '/v1/notifications' });
    },
    markNotificationRead(notificationId: string): Promise<Notification> {
      return request(NotificationSchema, {
        path: `/v1/notifications/${notificationId}/read`,
        method: 'POST',
      });
    },
    registerPushToken(body: {
      expoPushToken: string;
      platform: PushPlatform;
    }): Promise<PushTokenRegistrationResponse> {
      return request(PushTokenRegistrationResponseSchema, {
        path: '/v1/push-tokens',
        method: 'POST',
        body,
      });
    },
    submitReport(body: {
      videoAssetId: string;
      reason: string;
      details?: string;
    }): Promise<Report> {
      return request(ReportSchema, {
        path: '/v1/reports',
        method: 'POST',
        body: ReportSubmissionRequestSchema.parse(body),
      });
    },
  };
}

function createFetchTransport(options: CircleApiClientOptions): ApiTransport {
  const fetchImpl = options.fetchImpl ?? fetch;

  return async <T>(request: ApiRequest, schema: ZodType<T>): Promise<T> => {
    const response = await fetchImpl(joinUrl(options.baseUrl, request.path), {
      method: request.method ?? 'GET',
      headers: {
        ...(request.body === undefined
          ? {}
          : { 'Content-Type': 'application/json' }),
        ...withSessionToken(options.getSessionToken?.()),
        ...request.headers,
      },
      body:
        request.body === undefined ? undefined : JSON.stringify(request.body),
    });

    const payload = await parseResponsePayloadSafely(response);

    if (!response.ok) {
      const errorEnvelope = ErrorEnvelopeSchema.safeParse(payload);
      throw new ApiClientError(
        errorEnvelope.success
          ? errorEnvelope.data.error.message
          : `Request failed with status ${response.status}`,
        response.status,
        errorEnvelope.success ? errorEnvelope.data : null,
      );
    }

    return schema.parse(payload);
  };
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

function buildFeedListPath(options?: FeedListRequestOptions) {
  if (!options?.focusUploadId) {
    return '/v1/feed';
  }

  const params = new URLSearchParams();
  params.set('focusUploadId', options.focusUploadId);
  return `/v1/feed?${params.toString()}`;
}

async function parseResponsePayloadSafely(response: Response) {
  const rawBody = await response.text();

  if (rawBody.trim().length === 0) {
    return null;
  }

  return JSON.parse(rawBody) as unknown;
}

function withSessionToken(
  sessionToken?: string | null,
): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}
