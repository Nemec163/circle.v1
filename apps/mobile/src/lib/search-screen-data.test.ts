import { describe, expect, it } from 'vitest';

import type { FeedItem, UploadStatus } from '@circle/contracts';

import {
  buildLocalSearchResults,
  localSearchPromptChips,
} from './search-screen-data';

function makeUploadStatus(
  overrides: Partial<UploadStatus> & Pick<UploadStatus, 'uploadId'>,
): UploadStatus {
  return {
    uploadId: overrides.uploadId,
    status: overrides.status ?? 'ready',
    moderationStatus: overrides.moderationStatus ?? 'under_review',
    playbackUrl: overrides.playbackUrl ?? null,
    posterUrl: overrides.posterUrl ?? null,
    failureCode: overrides.failureCode ?? null,
    failureMessage: overrides.failureMessage ?? null,
    updatedAt: overrides.updatedAt ?? '2026-04-24T00:00:00.000Z',
  };
}

function makeFeedItem(overrides: Partial<FeedItem> & Pick<FeedItem, 'id'>) {
  return {
    id: overrides.id,
    playbackId: overrides.playbackId ?? 'playback_1',
    playbackUrl: overrides.playbackUrl ?? 'https://example.com/video.m3u8',
    fallbackPlaybackUrl:
      overrides.fallbackPlaybackUrl ?? 'https://example.com/video.mp4',
    posterUrl: overrides.posterUrl ?? 'https://example.com/poster.jpg',
    caption: overrides.caption ?? 'first circle',
    durationSeconds: overrides.durationSeconds ?? 12,
    creator: overrides.creator ?? {
      id: '55555555-5555-4555-8555-555555555555',
      displayName: 'Seed',
    },
    publishedAt: overrides.publishedAt ?? '2026-04-24T00:00:00.000Z',
  } satisfies FeedItem;
}

describe('search screen data', () => {
  it('builds local feed and upload search results', () => {
    const results = buildLocalSearchResults({
      feedItems: [
        makeFeedItem({
          id: '22222222-2222-4222-8222-222222222222',
        }),
      ],
      query: '',
      uploadItems: [
        makeUploadStatus({
          uploadId: '33333333-3333-4333-8333-333333333333',
          moderationStatus: 'published',
        }),
      ],
    });

    expect(results).toEqual({
      circles: [
        expect.objectContaining({
          actionLabel: 'Watch',
          href: '/',
          source: 'feed',
        }),
        expect.objectContaining({
          href: '/upload/33333333-3333-4333-8333-333333333333',
          source: 'upload',
        }),
      ],
    });
  });

  it('filters feed and upload results by query', () => {
    const results = buildLocalSearchResults({
      feedItems: [
        makeFeedItem({
          id: '22222222-2222-4222-8222-222222222222',
          caption: 'quiet morning circle',
        }),
      ],
      query: 'morning',
      uploadItems: [
        makeUploadStatus({
          uploadId: '33333333-3333-4333-8333-333333333333',
          moderationStatus: 'rejected',
        }),
        makeUploadStatus({
          uploadId: '44444444-4444-4444-8444-444444444444',
          moderationStatus: 'published',
        }),
      ],
    });

    expect(results.circles.map((circle) => circle.source)).toEqual(['feed']);
  });

  it('exposes local-only prompt chips used by the search screen', () => {
    expect(localSearchPromptChips).toContain('golden hour');
    expect(localSearchPromptChips).not.toContain('following');
  });
});
