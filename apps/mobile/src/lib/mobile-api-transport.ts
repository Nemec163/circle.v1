import {
  ApiClientError,
  type ApiRequest,
  type ApiTransport,
} from '@circle/api-client';
import { ErrorEnvelopeSchema } from '@circle/contracts';

import { clearLocalSessionState } from './clear-local-session-state';

export const DEFAULT_MOBILE_API_TIMEOUT_MS = 15_000;

type MobileApiTransportOptions = {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  getSessionToken?: () => string | null | undefined;
  timeoutMs?: number;
};

export function createMobileApiTransport(
  options: MobileApiTransportOptions,
): ApiTransport {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_MOBILE_API_TIMEOUT_MS;

  return async <T>(
    request: ApiRequest,
    schema: { parse: (payload: unknown) => T },
  ): Promise<T> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;

    try {
      response = await fetchImpl(joinUrl(options.baseUrl, request.path), {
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
        signal: controller.signal,
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new Error(
          'Circle took too long to respond. Check your connection and try again.',
        );
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }

    const payload = await parseResponsePayloadSafely(response);

    if (!response.ok) {
      const errorEnvelope = ErrorEnvelopeSchema.safeParse(payload);
      if (
        response.status === 401 &&
        errorEnvelope.success &&
        (errorEnvelope.data.error.code === 'SESSION_INVALID' ||
          errorEnvelope.data.error.code === 'SESSION_REQUIRED')
      ) {
        await clearLocalSessionState();
      }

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

export async function parseResponsePayloadSafely(response: Response) {
  const rawBody = await response.text();

  if (rawBody.trim().length === 0) {
    return null;
  }

  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    return { rawBody } as const;
  }
}

function isAbortError(error: unknown) {
  return (
    (typeof DOMException !== 'undefined' && error instanceof DOMException
      ? error.name === 'AbortError'
      : false) ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function joinUrl(baseUrl: string, path: string) {
  return `${baseUrl.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}

function withSessionToken(
  sessionToken?: string | null,
): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}
