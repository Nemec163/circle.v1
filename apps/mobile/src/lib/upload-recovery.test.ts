import { describe, expect, it } from 'vitest';

import {
  parsePersistedUploads,
  persistUploadIntent,
  persistUploadStatus,
  persistedUploadToStatus,
  removePersistedUpload,
  replacePersistedUploads,
  serializePersistedUploads,
} from './upload-recovery';

describe('upload recovery helpers', () => {
  it('persists a new upload intent with resumable metadata', () => {
    const uploads = persistUploadIntent(
      [],
      {
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        uploadUrl: 'https://storage.example/upload',
        status: 'waiting_for_upload',
        maxDurationSeconds: 30,
        expiresAt: '2026-04-09T09:00:00.000Z',
      },
      '2026-04-09T08:55:00.000Z',
    );

    expect(uploads).toEqual([
      expect.objectContaining({
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        status: 'waiting_for_upload',
        moderationStatus: 'under_review',
        uploadUrl: 'https://storage.example/upload',
        expiresAt: '2026-04-09T09:00:00.000Z',
      }),
    ]);
  });

  it('merges server status while preserving local upload grant details', () => {
    const withIntent = persistUploadIntent(
      [],
      {
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        uploadUrl: 'https://storage.example/upload',
        status: 'waiting_for_upload',
        maxDurationSeconds: 30,
        expiresAt: '2026-04-09T09:00:00.000Z',
      },
      '2026-04-09T08:55:00.000Z',
    );

    const withStatus = persistUploadStatus(withIntent, {
      uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
      status: 'processing',
      moderationStatus: 'under_review',
      playbackUrl: null,
      posterUrl: null,
      failureCode: null,
      failureMessage: null,
      updatedAt: '2026-04-09T08:56:00.000Z',
    });

    expect(withStatus).toEqual([
      expect.objectContaining({
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        status: 'processing',
        uploadUrl: 'https://storage.example/upload',
        expiresAt: '2026-04-09T09:00:00.000Z',
      }),
    ]);
    expect(persistedUploadToStatus(withStatus[0])).toEqual({
      uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
      status: 'processing',
      moderationStatus: 'under_review',
      playbackUrl: null,
      posterUrl: null,
      failureCode: null,
      failureMessage: null,
      updatedAt: '2026-04-09T08:56:00.000Z',
    });
  });

  it('drops invalid cached payloads instead of crashing hydration', () => {
    expect(parsePersistedUploads('{"bad":true}')).toEqual([]);
    expect(parsePersistedUploads('not-json')).toEqual([]);
  });

  it('replaces upload list refreshes without dropping local grant metadata', () => {
    const withIntent = persistUploadIntent(
      [],
      {
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        uploadUrl: 'https://storage.example/upload',
        status: 'waiting_for_upload',
        maxDurationSeconds: 30,
        expiresAt: '2026-04-09T09:00:00.000Z',
      },
      '2026-04-09T08:55:00.000Z',
    );

    const refreshed = replacePersistedUploads(withIntent, [
      {
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        status: 'ready',
        moderationStatus: 'published',
        playbackUrl: 'https://stream.mux.com/example.m3u8',
        posterUrl: 'https://image.mux.com/example.jpg',
        failureCode: null,
        failureMessage: null,
        updatedAt: '2026-04-09T08:57:00.000Z',
      },
    ]);

    expect(refreshed).toEqual([
      expect.objectContaining({
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        status: 'ready',
        moderationStatus: 'published',
        uploadUrl: 'https://storage.example/upload',
        expiresAt: '2026-04-09T09:00:00.000Z',
      }),
    ]);
  });

  it('drops ghost entries when the server refresh succeeds without them', () => {
    const refreshed = replacePersistedUploads(
      [
        {
          uploadId: 'ghost-upload',
          status: 'processing',
          moderationStatus: 'under_review',
          updatedAt: '2026-04-09T08:55:00.000Z',
          expiresAt: null,
          uploadUrl: null,
          playbackUrl: null,
          posterUrl: null,
          failureCode: null,
          failureMessage: null,
        },
      ],
      [],
    );

    expect(refreshed).toEqual([]);
  });

  it('removes a deleted upload from local recovery', () => {
    expect(
      removePersistedUpload(
        [
          {
            uploadId: 'keep-upload',
            status: 'ready',
            moderationStatus: 'published',
            updatedAt: '2026-04-09T08:55:00.000Z',
            expiresAt: null,
            uploadUrl: null,
            playbackUrl: 'https://stream.mux.com/example.m3u8',
            posterUrl: null,
            failureCode: null,
            failureMessage: null,
          },
          {
            uploadId: 'delete-upload',
            status: 'processing',
            moderationStatus: 'under_review',
            updatedAt: '2026-04-09T08:56:00.000Z',
            expiresAt: null,
            uploadUrl: null,
            playbackUrl: null,
            posterUrl: null,
            failureCode: null,
            failureMessage: null,
          },
        ],
        'delete-upload',
      ),
    ).toEqual([
      expect.objectContaining({
        uploadId: 'keep-upload',
      }),
    ]);
  });

  it('treats expired upload grants as failed during offline recovery', () => {
    expect(
      persistedUploadToStatus({
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        status: 'waiting_for_upload',
        moderationStatus: 'under_review',
        updatedAt: '2026-04-09T08:56:00.000Z',
        expiresAt: '2026-04-09T08:55:00.000Z',
        uploadUrl: 'https://storage.example/upload',
        playbackUrl: null,
        posterUrl: null,
        failureCode: null,
        failureMessage: null,
      }),
    ).toEqual({
      uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
      status: 'failed',
      moderationStatus: 'under_review',
      playbackUrl: null,
      posterUrl: null,
      failureCode: 'upload_grant_expired',
      failureMessage:
        'The upload slot expired before this device could confirm completion. Start a new upload.',
      updatedAt: '2026-04-09T08:56:00.000Z',
    });
  });

  it('round-trips a valid serialized cache payload', () => {
    const serialized = serializePersistedUploads([
      {
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        status: 'ready',
        moderationStatus: 'published',
        updatedAt: '2026-04-09T08:56:00.000Z',
        expiresAt: null,
        uploadUrl: null,
        playbackUrl: 'https://stream.mux.com/example.m3u8',
        posterUrl: 'https://image.mux.com/example.jpg',
        failureCode: null,
        failureMessage: null,
      },
    ]);

    expect(parsePersistedUploads(serialized)).toEqual([
      expect.objectContaining({
        uploadId: '77f2f5d8-273d-4355-84cc-316962d7cce8',
        moderationStatus: 'published',
        playbackUrl: 'https://stream.mux.com/example.m3u8',
      }),
    ]);
  });
});
