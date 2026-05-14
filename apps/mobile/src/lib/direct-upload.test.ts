import { describe, expect, it, vi } from 'vitest';

import {
  buildDirectUploadHeaders,
  uploadRecordingDraft,
} from './direct-upload';

describe('uploadRecordingDraft', () => {
  it('uploads a linked draft to the direct upload URL with PUT', async () => {
    const onProgress = vi.fn<(progress: number) => void>();
    const uploadAsync = vi.fn().mockResolvedValue({ status: 200 });
    const createUploadTask = vi
      .fn()
      .mockImplementation(
        async (
          url: string,
          fileUri: string,
          options: { headers?: Record<string, string> },
          progressCallback?: (progress: number) => void,
        ) => {
          progressCallback?.(0.5);

          return {
            options,
            uploadAsync,
            url,
            fileUri,
          };
        },
      );

    await expect(
      uploadRecordingDraft(
        {
          apiBaseUrl: 'https://api.circle.invalid',
          draft: {
            uri: 'file:///cache/circle-draft.mov',
            linkedUploadId: 'upload-123',
          },
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          uploadUrl: 'https://upload.circle.invalid/upload-123',
          onProgress,
        },
        { createUploadTask },
      ),
    ).resolves.toBeUndefined();

    expect(createUploadTask).toHaveBeenCalledWith(
      'https://upload.circle.invalid/upload-123',
      'file:///cache/circle-draft.mov',
      { headers: undefined },
      onProgress,
    );
    expect(uploadAsync).toHaveBeenCalled();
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

  it('adds auth only for first-party upload targets', () => {
    expect(
      buildDirectUploadHeaders({
        apiBaseUrl: 'https://api.circle.invalid',
        sessionToken: 'session-token',
        uploadUrl:
          'https://api.circle.invalid/v1/uploads/upload-123/stub-upload',
      }),
    ).toEqual({
      Authorization: 'Bearer session-token',
      'Content-Type': 'application/octet-stream',
    });

    expect(
      buildDirectUploadHeaders({
        apiBaseUrl: 'https://api.circle.invalid',
        sessionToken: 'session-token',
        uploadUrl: 'https://storage.mux.test/upload-123',
      }),
    ).toBeUndefined();
  });
});
