export const queueNames = {
  feedRefill: 'feed-refill',
  uploadReconciliation: 'upload-reconciliation',
  staleUploadCleanup: 'stale-upload-cleanup',
  moderationEnrichment: 'moderation-enrichment',
} as const;

export type QueueName = (typeof queueNames)[keyof typeof queueNames];
