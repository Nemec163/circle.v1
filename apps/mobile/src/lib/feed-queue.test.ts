import { describe, expect, it } from 'vitest';

import type { FeedItem } from '@circle/contracts';

import {
  rememberFeedItem,
  mergeFeedItems,
  shouldMountFeedPlayer,
  shouldPrefetchFeed,
} from './feed-queue';

function makeFeedItem(id: string): FeedItem {
  const suffix = id.padStart(12, '0');

  return {
    id: `00000000-0000-0000-0000-${suffix}`,
    playbackId: `playback-${id}`,
    playbackUrl: `https://cdn.circle.test/${id}.m3u8`,
    fallbackPlaybackUrl: `https://cdn.circle.test/${id}.mp4`,
    posterUrl: `https://cdn.circle.test/${id}.jpg`,
    caption: `caption-${id}`,
    durationSeconds: 12,
    creator: {
      id: `10000000-0000-0000-0000-${suffix}`,
      displayName: `creator-${id}`,
    },
    publishedAt: '2026-04-10T00:00:00.000Z',
  };
}

describe('feed queue helpers', () => {
  it('tracks a bounded recent history without duplicates', () => {
    const history = ['a', 'b', 'c', 'd', 'e', 'f'];

    expect(rememberFeedItem(history, 'c')).toEqual([
      'a',
      'b',
      'd',
      'e',
      'f',
      'c',
    ]);
    expect(rememberFeedItem(history, 'g')).toEqual([
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
    ]);
  });

  it('appends only unseen feed items when the server sends repeats', () => {
    const currentItems = [makeFeedItem('1'), makeFeedItem('2')];
    const incomingItems = [
      makeFeedItem('2'),
      makeFeedItem('3'),
      makeFeedItem('3'),
      makeFeedItem('4'),
    ];

    expect(
      mergeFeedItems({
        currentItems,
        incomingItems,
        recentItemIds: [
          '00000000-0000-0000-0000-000000000001',
          '00000000-0000-0000-0000-000000000002',
        ],
      }).map((item) => item.id),
    ).toEqual([
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000003',
      '00000000-0000-0000-0000-000000000004',
    ]);
  });

  it('allows cooldown bypass only when the batch has no fully fresh items', () => {
    const currentItems = [makeFeedItem('1'), makeFeedItem('2')];

    expect(
      mergeFeedItems({
        currentItems,
        incomingItems: [makeFeedItem('1'), makeFeedItem('3')],
        recentItemIds: [
          '00000000-0000-0000-0000-000000000001',
          '00000000-0000-0000-0000-000000000002',
          '00000000-0000-0000-0000-000000000003',
        ],
      }).map((item) => item.id),
    ).toEqual([
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000003',
    ]);
  });

  it('bounds player mounting and prefetch thresholds around the active item', () => {
    expect(shouldMountFeedPlayer(2, 2)).toBe(true);
    expect(shouldMountFeedPlayer(3, 2)).toBe(true);
    expect(shouldMountFeedPlayer(4, 2)).toBe(false);

    expect(shouldPrefetchFeed(0, 5)).toBe(false);
    expect(shouldPrefetchFeed(2, 5)).toBe(true);
  });
});
