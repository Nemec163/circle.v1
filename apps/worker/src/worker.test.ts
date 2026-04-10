import { describe, expect, it, vi } from 'vitest';
import type { Queue } from 'bullmq';
import type { Pool, PoolClient } from 'pg';

import {
  enqueueOutstandingUploadRecovery,
  uploadWorkerTestHelpers,
} from './worker.js';

describe('worker recovery bootstrap', () => {
  it('rebuilds recovery jobs for active uploads from Postgres state', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          asset_status: 'created',
          client_completed_at: null,
          expires_at: '2026-04-09T13:05:00.000Z',
          ready_at: null,
          upload_id: 'upload-created',
          upload_status: 'created',
          upload_updated_at: '2026-04-09T13:00:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T13:00:00.000Z',
        },
        {
          asset_status: 'processing',
          client_completed_at: '2026-04-09T13:06:00.000Z',
          expires_at: '2026-04-09T13:05:00.000Z',
          ready_at: null,
          upload_id: 'upload-processing',
          upload_status: 'processing',
          upload_updated_at: '2026-04-09T13:06:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T13:06:00.000Z',
        },
        {
          asset_status: 'ready',
          client_completed_at: '2026-04-09T12:00:00.000Z',
          expires_at: '2026-04-09T11:55:00.000Z',
          ready_at: '2026-04-09T12:10:00.000Z',
          upload_id: 'upload-shadow-ready',
          upload_status: 'ready',
          upload_updated_at: '2026-04-09T12:10:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T12:10:00.000Z',
        },
        {
          asset_status: 'failed',
          client_completed_at: '2026-04-09T11:00:00.000Z',
          expires_at: '2026-04-09T10:55:00.000Z',
          ready_at: null,
          upload_id: 'upload-failed',
          upload_status: 'failed',
          upload_updated_at: '2026-04-09T12:10:00.000Z',
          visibility_state: 'shadow',
          visibility_updated_at: '2026-04-09T12:10:00.000Z',
        },
      ],
    } as never);
    const pool = createPool(query);
    const reconciliationQueue = createQueueMock();
    const cleanupQueue = createQueueMock();
    const now = () => new Date('2026-04-09T13:10:00.000Z');

    await enqueueOutstandingUploadRecovery(
      pool,
      reconciliationQueue,
      cleanupQueue,
      now,
    );

    expect(reconciliationQueue.add).toHaveBeenNthCalledWith(
      1,
      'reconcile-upload',
      { uploadId: 'upload-created' },
      expect.objectContaining({
        delay: 5000,
        jobId: 'reconcile-upload__bootstrap__grant-expiry__upload-created',
      }),
    );
    expect(reconciliationQueue.add).toHaveBeenNthCalledWith(
      2,
      'reconcile-upload',
      { uploadId: 'upload-processing' },
      expect.objectContaining({
        delay: uploadWorkerTestHelpers.IMMEDIATE_RECOVERY_DELAY_MS,
        jobId:
          'reconcile-upload__bootstrap__processing-bootstrap__upload-processing',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      1,
      'cleanup-stale-upload',
      { uploadId: 'upload-created' },
      expect.objectContaining({
        delay: 86105000,
        jobId:
          'cleanup-stale-upload__bootstrap__recovery-window__upload-created',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      2,
      'cleanup-stale-upload',
      { uploadId: 'upload-processing' },
      expect.objectContaining({
        delay: 86165000,
        jobId:
          'cleanup-stale-upload__bootstrap__recovery-window__upload-processing',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      3,
      'cleanup-stale-upload',
      { uploadId: 'upload-shadow-ready' },
      expect.objectContaining({
        delay:
          uploadWorkerTestHelpers.UNPUBLISHED_READY_RETENTION_MS -
          60 * 60 * 1_000 +
          5_000,
        jobId:
          'cleanup-stale-upload__bootstrap__shadow-retention__upload-shadow-ready',
      }),
    );
    expect(cleanupQueue.add).toHaveBeenNthCalledWith(
      4,
      'cleanup-stale-upload',
      { uploadId: 'upload-failed' },
      expect.objectContaining({
        delay:
          uploadWorkerTestHelpers.FAILED_UPLOAD_RETENTION_MS -
          60 * 60 * 1_000 +
          5_000,
        jobId:
          'cleanup-stale-upload__bootstrap__failed-retention__upload-failed',
      }),
    );
  });
});

function createPool(query: unknown) {
  const client = {
    query: query as PoolClient['query'],
    release: vi.fn(),
  } as unknown as PoolClient;

  return {
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as Pool;
}

function createQueueMock() {
  return {
    add: vi.fn().mockResolvedValue(undefined),
  } as unknown as Queue;
}
