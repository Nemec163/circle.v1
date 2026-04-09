import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { UploadServiceError } from '../services/upload-service.js';

export async function registerUploadRoutes(app: FastifyInstance) {
  app.post('/', async (request, reply) => {
    const session = requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    try {
      const uploadIntent = await app.services.uploads.createUpload(session.id);
      return reply.status(201).send(uploadIntent);
    } catch (error) {
      return sendUploadError(request, reply, error);
    }
  });

  app.get('/', async (request, reply) => {
    const session = requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.uploads.listUploads(session.id);
  });

  app.get('/:id', async (request, reply) => {
    const session = requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const upload = await app.services.uploads.getUpload(
      session.id,
      (request.params as { id: string }).id,
    );

    if (!upload) {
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

    return upload;
  });

  app.post('/:id/client-complete', async (request, reply) => {
    const session = requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const upload = await app.services.uploads.markClientComplete(
      session.id,
      (request.params as { id: string }).id,
    );

    if (!upload) {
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
