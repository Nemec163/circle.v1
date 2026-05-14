import type { FastifyReply, FastifyRequest } from 'fastify';

import { createErrorEnvelope, getRequestId } from './error-envelope.js';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function readUuidParam(
  request: FastifyRequest,
  reply: FastifyReply,
  paramName: string,
  errorCode: string,
  message: string,
) {
  const value = (request.params as Record<string, unknown> | undefined)?.[
    paramName
  ];

  if (typeof value === 'string' && uuidPattern.test(value)) {
    return value;
  }

  reply.status(400).send(
    createErrorEnvelope(errorCode, message, undefined, {
      requestId: getRequestId(request),
    }),
  );
  return null;
}

export function readUuidQuery(
  request: FastifyRequest,
  reply: FastifyReply,
  queryName: string,
  errorCode: string,
  message: string,
) {
  const value = (request.query as Record<string, unknown> | undefined)?.[
    queryName
  ];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (typeof value === 'string' && uuidPattern.test(value)) {
    return value;
  }

  reply.status(400).send(
    createErrorEnvelope(errorCode, message, undefined, {
      requestId: getRequestId(request),
    }),
  );
  return null;
}

export function readPositiveIntegerQuery(
  request: FastifyRequest,
  reply: FastifyReply,
  queryName: string,
  options: {
    errorCode: string;
    max?: number;
    message: string;
    min?: number;
  },
) {
  const value = (request.query as Record<string, unknown> | undefined)?.[
    queryName
  ];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number.parseInt(value, 10)
        : Number.NaN;
  const min = options.min ?? 1;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;

  if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
    return parsed;
  }

  reply.status(400).send(
    createErrorEnvelope(options.errorCode, options.message, undefined, {
      requestId: getRequestId(request),
    }),
  );
  return null;
}
