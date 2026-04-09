import { Queue } from 'bullmq';

import { queueNames } from './queue-names.js';
import { createRedisConnection } from './connection.js';

type AppQueues = {
  connection: unknown;
  feedRefill: Queue;
  uploadReconciliation: Queue;
  staleUploadCleanup: Queue;
  moderationEnrichment: Queue;
};

export function createQueues(redisUrl: string): AppQueues {
  const connection = createRedisConnection(redisUrl);

  return {
    connection,
    feedRefill: new Queue(queueNames.feedRefill, { connection }),
    uploadReconciliation: new Queue(queueNames.uploadReconciliation, {
      connection,
    }),
    staleUploadCleanup: new Queue(queueNames.staleUploadCleanup, {
      connection,
    }),
    moderationEnrichment: new Queue(queueNames.moderationEnrichment, {
      connection,
    }),
  };
}
