import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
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

  app.put('/:id/stub-upload', async (request, reply) => {
    const accepted = await app.services.uploads.acceptStubUpload(
      (request.params as { id: string }).id,
    );

    if (!accepted) {
      return sendUploadNotFound(request, reply);
    }

    return reply.status(200).send({ accepted: true });
  });

  app.post('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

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
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    return app.services.uploads.listUploads(session.id);
  });

  app.get('/:id', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const upload = await app.services.uploads.getUpload(
      session.id,
      (request.params as { id: string }).id,
    );

    if (!upload) {
      return sendUploadNotFound(request, reply);
    }

    return upload;
  });

  app.post('/:id/client-complete', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const upload = await app.services.uploads.markClientComplete(
      session.id,
      (request.params as { id: string }).id,
    );

    if (!upload) {
      return sendUploadNotFound(request, reply);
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
