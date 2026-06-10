import type { Queue } from 'bullmq';

import {
  moderationJobNames,
  type ModerationEnrichmentJobData,
  uploadLifecycleJobNames,
  type StaleUploadCleanupJobData,
  type UploadReconciliationJobData,
} from '@circle/config';

import { createQueues } from './queues.js';

const DIRECT_UPLOAD_RECOVERY_BUFFER_MS = 5_000;
const DEFAULT_RECONCILIATION_DELAY_MS = 10_000;
const STALE_UPLOAD_CLEANUP_DELAY_MS = 24 * 60 * 60 * 1_000;

export interface UploadLifecycleJobScheduler {
  close(): Promise<void>;
  scheduleModerationEnrichment(
    uploadId: string,
    reason?: ModerationEnrichmentJobData['reason'],
  ): Promise<void>;
  scheduleDeletedUploadCleanup(uploadId: string): Promise<void>;
  scheduleInitialReconciliation(
    uploadId: string,
    expiresAt: string,
  ): Promise<void>;
  scheduleReconciliation(uploadId: string, delayMs?: number): Promise<void>;
  scheduleStaleCleanup(uploadId: string, expiresAt: string): Promise<void>;
}

export function createNoopUploadLifecycleJobScheduler(): UploadLifecycleJobScheduler {
  return {
    async close() {
      return undefined;
    },
    async scheduleModerationEnrichment() {
      return undefined;
    },
    async scheduleDeletedUploadCleanup() {
      return undefined;
    },
    async scheduleInitialReconciliation() {
      return undefined;
    },
    async scheduleReconciliation() {
      return undefined;
    },
    async scheduleStaleCleanup() {
      return undefined;
    },
  };
}

export function createBullMqUploadLifecycleJobScheduler(
  redisUrl: string,
  now: () => Date = () => new Date(),
): UploadLifecycleJobScheduler {
  const queues = createQueues(redisUrl);

  return {
    async close() {
      await Promise.all([
        queues.uploadReconciliation.close(),
        queues.staleUploadCleanup.close(),
        queues.moderationEnrichment.close(),
      ]);
    },
    async scheduleInitialReconciliation(uploadId, expiresAt) {
      await enqueueReconciliation(
        queues.uploadReconciliation,
        { uploadId },
        getMillisecondsUntil(expiresAt, now) + DIRECT_UPLOAD_RECOVERY_BUFFER_MS,
      );
    },
    async scheduleReconciliation(
      uploadId,
      delayMs = DEFAULT_RECONCILIATION_DELAY_MS,
    ) {
      await enqueueReconciliation(
        queues.uploadReconciliation,
        { uploadId },
        delayMs,
      );
    },
    async scheduleModerationEnrichment(uploadId, reason = 'asset_ready') {
      await enqueueModeration(
        queues.moderationEnrichment,
        {
          reason,
          uploadId,
        },
        `moderation__${uploadId}__${reason}`,
      );
    },
    async scheduleDeletedUploadCleanup(uploadId) {
      await enqueueCleanup(queues.staleUploadCleanup, { uploadId }, 0);
    },
    async scheduleStaleCleanup(uploadId, expiresAt) {
      await enqueueCleanup(
        queues.staleUploadCleanup,
        { uploadId },
        getMillisecondsUntil(expiresAt, now) +
          DIRECT_UPLOAD_RECOVERY_BUFFER_MS +
          STALE_UPLOAD_CLEANUP_DELAY_MS,
      );
    },
  };
}

async function enqueueReconciliation(
  queue: Queue,
  data: UploadReconciliationJobData,
  delayMs: number,
) {
  await safeAdd(
    queue,
    uploadLifecycleJobNames.reconcile,
    data,
    Math.max(delayMs, 0),
    5,
  );
}

async function enqueueCleanup(
  queue: Queue,
  data: StaleUploadCleanupJobData,
  delayMs: number,
) {
  await safeAdd(
    queue,
    uploadLifecycleJobNames.cleanup,
    data,
    Math.max(delayMs, 0),
    3,
  );
}

async function enqueueModeration(
  queue: Queue,
  data: ModerationEnrichmentJobData,
  jobId: string,
) {
  try {
    await queue.add(moderationJobNames.enrich, data, {
      attempts: 5,
      backoff: {
        type: 'exponential',
        delay: 5_000,
      },
      jobId,
      removeOnComplete: true,
      removeOnFail: true,
    });
  } catch (error) {
    console.warn(
      `Could not enqueue ${moderationJobNames.enrich} for upload moderation.`,
      error,
    );
  }
}

async function safeAdd(
  queue: Queue,
  name: string,
  data:
    | ModerationEnrichmentJobData
    | StaleUploadCleanupJobData
    | UploadReconciliationJobData,
  delayMs: number,
  attempts: number,
) {
  try {
    await queue.add(name, data, {
      attempts,
      backoff: {
        type: 'exponential',
        delay: 5_000,
      },
      delay: delayMs,
      removeOnComplete: true,
      removeOnFail: true,
    });
  } catch (error) {
    console.warn(`Could not enqueue ${name} for upload recovery.`, error);
  }
}

function getMillisecondsUntil(isoTimestamp: string, now: () => Date) {
  const target = new Date(isoTimestamp).getTime();

  if (!Number.isFinite(target)) {
    return 0;
  }

  return Math.max(target - now().getTime(), 0);
}
