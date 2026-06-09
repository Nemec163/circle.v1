import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { ReportSubmissionRequestSchema } from '@circle/contracts';

import { requireSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { ReportServiceError } from '../services/report-service.js';

export async function registerReportRoutes(app: FastifyInstance) {
  app.post('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    const config = await app.services.runtimeConfig.getConfig();

    if (!config.features.reportingEnabled) {
      return reply.status(403).send(
        createErrorEnvelope(
          'FEATURE_DISABLED',
          'Reporting is currently disabled.',
          undefined,
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    const parsedBody = ReportSubmissionRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'REPORT_SUBMISSION_INVALID',
          'Report submission payload is invalid.',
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
      const result = await app.services.reports.submitReport({
        sessionId: session.id,
        videoAssetId: parsedBody.data.videoAssetId,
        reason: parsedBody.data.reason,
        details: parsedBody.data.details,
      });

      return reply.status(result.created ? 201 : 200).send(result.report);
    } catch (error) {
      return sendReportError(request, reply, error);
    }
  });
}

function sendReportError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
) {
  if (error instanceof ReportServiceError) {
    return reply.status(error.statusCode).send(
      createErrorEnvelope(error.code, error.message, undefined, {
        requestId: getRequestId(request),
        retryable: error.retryable,
      }),
    );
  }

  throw error;
}
