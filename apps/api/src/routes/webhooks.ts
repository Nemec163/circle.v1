import { createHmac, timingSafeEqual } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';

export async function registerWebhookRoutes(app: FastifyInstance) {
  app.register(async (webhookApp) => {
    webhookApp.addContentTypeParser(
      'application/json',
      { parseAs: 'string' },
      (_request, body, done) => done(null, body),
    );

    webhookApp.post('/mux', async (request, reply) => {
      if (!app.env.MUX_WEBHOOK_SECRET) {
        return reply.status(503).send(
          createErrorEnvelope(
            'MUX_WEBHOOKS_UNAVAILABLE',
            'Mux webhook verification is unavailable until the webhook secret is configured.',
            undefined,
            {
              requestId: getRequestId(request),
              retryable: true,
            },
          ),
        );
      }

      const signature = request.headers['mux-signature'];
      const rawBody = String(request.body ?? '');

      if (
        !isMuxSignatureValid(rawBody, signature, app.env.MUX_WEBHOOK_SECRET)
      ) {
        return reply
          .status(401)
          .send(
            createErrorEnvelope(
              'MUX_WEBHOOK_SIGNATURE_INVALID',
              'Mux webhook signature did not verify.',
              undefined,
              { requestId: getRequestId(request) },
            ),
          );
      }

      let event: Parameters<typeof app.services.uploads.processMuxWebhook>[0];

      try {
        event = JSON.parse(rawBody) as Parameters<
          typeof app.services.uploads.processMuxWebhook
        >[0];
      } catch {
        return reply
          .status(400)
          .send(
            createErrorEnvelope(
              'MUX_WEBHOOK_BODY_INVALID',
              'Mux webhook payload must be valid JSON.',
              undefined,
              { requestId: getRequestId(request) },
            ),
          );
      }

      const accepted = await app.services.uploads.processMuxWebhook(event);

      if (
        accepted &&
        (event.type === 'video.asset.ready' ||
          event.type === 'video.asset.errored')
      ) {
        await app.services.feed.invalidateInventory();
      }

      if (
        accepted &&
        event.data.passthrough &&
        event.type === 'video.asset.created'
      ) {
        void app.services.uploadJobs.scheduleReconciliation(
          event.data.passthrough,
          15_000,
        );
      }

      return reply.status(accepted ? 202 : 200).send({
        accepted,
        received: true,
      });
    });
  });
}

function isMuxSignatureValid(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  secret: string,
) {
  if (!signatureHeader || Array.isArray(signatureHeader)) {
    return false;
  }

  const parts = Object.fromEntries(
    signatureHeader.split(',').map((entry) => {
      const [key, value] = entry.split('=');
      return [key?.trim(), value?.trim()];
    }),
  );

  if (!parts.t || !parts.v1) {
    return false;
  }

  const timestamp = Number(parts.t);

  if (!Number.isFinite(timestamp)) {
    return false;
  }

  if (Math.abs(Math.floor(Date.now() / 1_000) - timestamp) > 300) {
    return false;
  }

  const expected = createHmac('sha256', secret)
    .update(`${parts.t}.${rawBody}`)
    .digest('hex');

  try {
    return timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
  } catch {
    return false;
  }
}
