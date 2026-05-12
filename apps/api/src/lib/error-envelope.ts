import type { FastifyRequest } from 'fastify';

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId?: string | null;
    retryable: boolean;
    details?: Record<string, unknown>;
  };
}

export function createErrorEnvelope(
  code: string,
  message: string,
  details?: Record<string, unknown>,
  options: { requestId?: string | null; retryable?: boolean } = {},
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      requestId: options.requestId ?? null,
      retryable: options.retryable ?? false,
      ...(details ? { details } : {}),
    },
  };
}

export function getRequestId(request: FastifyRequest): string | null {
  return request.id ?? null;
}
