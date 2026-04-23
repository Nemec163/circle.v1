import { beforeEach, describe, expect, it, vi } from 'vitest';

const values = new Map<string, string>();

vi.mock('./async-key-value-storage', () => ({
  asyncKeyValueStorage: {
    deleteItem: vi.fn(async (key: string) => {
      values.delete(key);
    }),
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  },
}));

import { uploadRecoveryStorage } from './upload-recovery-storage';

describe('upload recovery storage', () => {
  beforeEach(() => {
    values.clear();
  });

  it('moves persisted upload recovery to the rotated session token', async () => {
    await uploadRecoveryStorage.setUploads('old-token', [
      {
        uploadId: '0ad0f991-16d5-4c1d-ae68-42d73db1b41f',
        status: 'waiting_for_upload',
        moderationStatus: 'under_review',
        updatedAt: '2026-04-09T00:00:00.000Z',
        expiresAt: '2026-04-09T00:05:00.000Z',
        uploadUrl: 'https://example.com/upload',
        playbackUrl: null,
        posterUrl: null,
        failureCode: null,
        failureMessage: null,
      },
    ]);

    await uploadRecoveryStorage.transferUploads('old-token', 'new-token');

    await expect(
      uploadRecoveryStorage.getUploads('old-token'),
    ).resolves.toEqual([]);
    await expect(
      uploadRecoveryStorage.getUploads('new-token'),
    ).resolves.toHaveLength(1);
  });
});
