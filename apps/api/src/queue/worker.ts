import { Worker } from 'bullmq';

import { loadEnv } from '../config/env.js';
import { createRedisConnection } from './connection.js';
import { queueNames } from './queue-names.js';

type QueueWorkers = {
  connection: unknown;
  feedRefill: Worker;
  uploadReconciliation: Worker;
  staleUploadCleanup: Worker;
  moderationEnrichment: Worker;
};

export function createQueueWorkers(redisUrl: string): QueueWorkers {
  const connection = createRedisConnection(redisUrl);
  const noOpProcessor = async (jobName: string, jobId: string | undefined) => ({
    jobId,
    jobName,
    status: 'scaffolded',
  });

  return {
    connection,
    feedRefill: new Worker(
      queueNames.feedRefill,
      async (job) => noOpProcessor(job.name, job.id),
      {
        connection,
      },
    ),
    uploadReconciliation: new Worker(
      queueNames.uploadReconciliation,
      async (job) => noOpProcessor(job.name, job.id),
      {
        connection,
      },
    ),
    staleUploadCleanup: new Worker(
      queueNames.staleUploadCleanup,
      async (job) => noOpProcessor(job.name, job.id),
      {
        connection,
      },
    ),
    moderationEnrichment: new Worker(
      queueNames.moderationEnrichment,
      async (job) => noOpProcessor(job.name, job.id),
      {
        connection,
      },
    ),
  };
}

const isEntrypoint = process.argv[1]?.endsWith('worker.ts');

if (isEntrypoint) {
  const env = loadEnv();
  createQueueWorkers(env.REDIS_URL);
  console.info('Queue worker scaffold started.');
}
