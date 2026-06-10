import { describe, expect, it, vi } from 'vitest';

import { uploadRecordingDraft } from './direct-upload';

describe('uploadRecordingDraft', () => {
  it('uploads a linked draft to the direct upload URL with PUT', async () => {
    const onProgress = vi.fn<(progress: number) => void>();
    const onTask = vi.fn();
    const uploadAsync = vi.fn().mockResolvedValue({ status: 200 });
    const uploadTask = {
      cancelAsync: vi.fn(),
      uploadAsync,
    };
    const createUploadTask = vi
      .fn()
      .mockImplementation(
        async (
          url: string,
          fileUri: string,
          progressCallback?: (progress: number) => void,
        ) => {
          progressCallback?.(0.5);

          return {
            ...uploadTask,
            url,
            fileUri,
          };
        },
      );

    await expect(
      uploadRecordingDraft(
        {
          draft: {
            uri: 'file:///cache/circle-draft.mov',
            linkedUploadId: 'upload-123',
          },
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          uploadUrl: 'https://upload.circle.invalid/upload-123',
          onTask,
          onProgress,
        },
        { createUploadTask },
      ),
    ).resolves.toBeUndefined();

    expect(createUploadTask).toHaveBeenCalledWith(
      'https://upload.circle.invalid/upload-123',
      'file:///cache/circle-draft.mov',
      onProgress,
    );
    expect(uploadAsync).toHaveBeenCalled();
    expect(onTask).toHaveBeenCalledWith(expect.objectContaining(uploadTask));
    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(onProgress).toHaveBeenCalledWith(1);
  });

  it('fails fast when the upload grant already expired', async () => {
    const createUploadTask = vi.fn();

    await expect(
      uploadRecordingDraft(
        {
          draft: {
            uri: 'file:///cache/circle-draft.mov',
            linkedUploadId: 'upload-123',
          },
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
          uploadUrl: 'https://upload.circle.invalid/upload-123',
        },
        { createUploadTask },
      ),
    ).rejects.toThrow('expired');

    expect(createUploadTask).not.toHaveBeenCalled();
  });
});
