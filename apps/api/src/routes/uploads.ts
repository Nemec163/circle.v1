import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import {
  UploadIntentCreateRequestSchema,
  UploadPreflightRequestSchema,
} from '@circle/contracts';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { readUuidParam } from '../lib/request-validation.js';
import { toSessionViewer } from '../services/session-store.js';
import { UploadServiceError } from '../services/upload-service.js';

export async function registerUploadRoutes(app: FastifyInstance) {
  const rawUploadBodyParser = (
    _request: FastifyRequest,
    payload: string | Buffer,
    done: (error: Error | null, body: Buffer) => void,
  ) => {
    done(null, Buffer.isBuffer(payload) ? payload : Buffer.from(payload));
  };

  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer' },
    rawUploadBodyParser,
  );
  app.addContentTypeParser(
    /^video\/.*/,
    { parseAs: 'buffer' },
    rawUploadBodyParser,
  );

  app.put(
    '/:id/stub-upload',
    {
      bodyLimit: Math.max(app.env.RUNTIME_MAX_UPLOAD_SIZE_MB, 1) * 1024 * 1024,
    },
    async (request, reply) => {
      const session = await requireSession(app.services, request, reply);
      const uploadId = readUuidParam(
        request,
        reply,
        'id',
        'UPLOAD_ID_INVALID',
        'Upload id must be a valid UUID.',
      );

      if (!session || !uploadId) {
        return reply;
      }

      const upload = await app.services.uploads.getUpload(
        toSessionViewer(session),
        uploadId,
      );

      if (!upload) {
        return sendUploadNotFound(request, reply);
      }

      const accepted = await app.services.uploads.acceptStubUpload(uploadId);

      if (!accepted) {
        return sendUploadNotFound(request, reply);
      }

      void app.services.uploadJobs.scheduleReconciliation(uploadId, 3_000);

      return reply.status(200).send({ accepted: true });
    },
  );

  app.post('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const parsedBody = UploadIntentCreateRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'UPLOAD_CREATE_INVALID',
          'Upload creation payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const uploadIntent = await app.services.uploads.createUpload(
        toSessionViewer(session),
        parsedBody.data,
      );
      void app.services.uploadJobs.scheduleInitialReconciliation(
        uploadIntent.uploadId,
        uploadIntent.expiresAt,
      );
      void app.services.uploadJobs.scheduleStaleCleanup(
        uploadIntent.uploadId,
        uploadIntent.expiresAt,
      );
      return reply.status(201).send(uploadIntent);
    } catch (error) {
      return sendUploadError(request, reply, error);
    }
  });

  app.post('/preflight', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const parsedBody = UploadPreflightRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'UPLOAD_PREFLIGHT_INVALID',
          'Upload preflight payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      return reply
        .status(200)
        .send(
          await app.services.uploads.preflightUpload(
            toSessionViewer(session),
            parsedBody.data,
          ),
        );
    } catch (error) {
      return sendUploadError(request, reply, error);
    }
  });

  app.get('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.uploads.listUploads(toSessionViewer(session));
  });

  app.get('/:id', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);
    const uploadId = readUuidParam(
      request,
      reply,
      'id',
      'UPLOAD_ID_INVALID',
      'Upload id must be a valid UUID.',
    );

    if (!session || !uploadId) {
      return reply;
    }

    const upload = await app.services.uploads.getUpload(
      toSessionViewer(session),
      uploadId,
    );

    if (!upload) {
      return sendUploadNotFound(request, reply);
    }

    return upload;
  });

  app.post('/:id/client-complete', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);
    const uploadId = readUuidParam(
      request,
      reply,
      'id',
      'UPLOAD_ID_INVALID',
      'Upload id must be a valid UUID.',
    );

    if (!session || !uploadId) {
      return reply;
    }

    const upload = await app.services.uploads.markClientComplete(
      toSessionViewer(session),
      uploadId,
    );

    if (!upload) {
      return sendUploadNotFound(request, reply);
    }

    void app.services.uploadJobs.scheduleReconciliation(uploadId);

    return upload;
  });
}

function sendUploadError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
) {
  if (error instanceof UploadServiceError) {
    return reply.status(error.statusCode).send(
      createErrorEnvelope(error.code, error.message, undefined, {
        requestId: getRequestId(request),
        retryable: error.retryable,
      }),
    );
  }

  throw error;
}

function sendUploadNotFound(request: FastifyRequest, reply: FastifyReply) {
  return reply
    .status(404)
    .send(
      createErrorEnvelope(
        'UPLOAD_NOT_FOUND',
        'Upload was not found for this session.',
        undefined,
        { requestId: getRequestId(request) },
      ),
    );
}
