import {
  AnonymousSessionResponseSchema,
  ConfigSchema,
  ErrorEnvelopeSchema,
  FeedListResponseSchema,
  FeedResponseSchema,
  NotificationListSchema,
  NotificationSchema,
  PushTokenRegistrationResponseSchema,
  UploadDeleteResponseSchema,
  UploadIntentSchema,
  UploadListSchema,
  UploadStatusSchema,
  type AnonymousSessionResponse,
  type Config,
  type ErrorEnvelope,
  type FeedListResponse,
  type FeedResponse,
  type Notification,
  type NotificationList,
  type PushPlatform,
  type PushTokenRegistrationResponse,
  type UploadDeleteResponse,
  type UploadIntent,
  type UploadList,
  type UploadStatus,
} from '@circle/contracts';
import type { ZodType } from 'zod';

export const apiClientPackageName = '@circle/api-client';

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

export const ApiError = ApiClientError;

export function createApiClient(options: CircleApiClientOptions) {
  const transport = options.transport ?? createFetchTransport(options);

  const request = <T>(schema: ZodType<T>, req: ApiRequest) =>
    transport<T>(req, schema);

  const getFeedNext = () =>
    request(FeedResponseSchema, { path: '/v1/feed/next' });
  const getFeed = () => request(FeedListResponseSchema, { path: '/v1/feed' });

  return {
    createAnonymousSession(): Promise<AnonymousSessionResponse> {
      return request(AnonymousSessionResponseSchema, {
        path: '/v1/session/anonymous',
        method: 'POST',
      });
    },
    getConfig(): Promise<Config> {
      return request(ConfigSchema, { path: '/v1/config' });
    },
    getFeedNext(): Promise<FeedResponse> {
      return getFeedNext();
    },
    getFeed(): Promise<FeedListResponse> {
      return getFeed();
    },
    getNextFeed(): Promise<FeedResponse> {
      return getFeedNext();
    },
    createUploadIntent(body?: Record<string, unknown>): Promise<UploadIntent> {
      return request(UploadIntentSchema, {
        path: '/v1/uploads',
        method: 'POST',
        body,
      });
    },
    getUploadStatus(uploadId: string): Promise<UploadStatus> {
      return request(UploadStatusSchema, { path: `/v1/uploads/${uploadId}` });
    },
    listUploads(): Promise<UploadList> {
      return request(UploadListSchema, { path: '/v1/uploads' });
    },
    deleteUpload(uploadId: string): Promise<UploadDeleteResponse> {
      return request(UploadDeleteResponseSchema, {
        path: `/v1/uploads/${uploadId}`,
        method: 'DELETE',
      });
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

    const payload = (await response.json()) as unknown;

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

function withSessionToken(
  sessionToken?: string | null,
): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}
