import { describe, expect, it, vi } from 'vitest';

import type { FeedItem } from '@circle/contracts';

import {
  appendNextFeedItems,
  getNextFeedIndex,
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
    expect(shouldMountFeedPlayer(1, 2)).toBe(false);
    expect(shouldMountFeedPlayer(2, 2)).toBe(true);
    expect(shouldMountFeedPlayer(3, 2)).toBe(false);
    expect(shouldMountFeedPlayer(4, 2)).toBe(false);

    expect(shouldPrefetchFeed(0, 5)).toBe(false);
    expect(shouldPrefetchFeed(1, 5)).toBe(false);
    expect(shouldPrefetchFeed(2, 5)).toBe(true);
  });

  it('returns a bounded next index for accessible feed navigation', () => {
    expect(getNextFeedIndex(0, 3)).toBe(1);
    expect(getNextFeedIndex(1, 3)).toBe(2);
    expect(getNextFeedIndex(2, 3)).toBeNull();
    expect(getNextFeedIndex(0, 0)).toBeNull();
  });

  it('keeps requesting /next until a truly new item can be appended', async () => {
    const currentItems = [
      makeFeedItem('1'),
      makeFeedItem('2'),
      makeFeedItem('3'),
    ];
    const fetchNextFeed = vi
      .fn()
      .mockResolvedValueOnce({
        item: makeFeedItem('2'),
        emptyReason: null,
      })
      .mockResolvedValueOnce({
        item: makeFeedItem('4'),
        emptyReason: null,
      });

    await expect(
      appendNextFeedItems({
        currentItems,
        fetchNextFeed,
        recentItemIds: [
          '00000000-0000-0000-0000-000000000001',
          '00000000-0000-0000-0000-000000000002',
        ],
      }).then((items) => items.map((item) => item.id)),
    ).resolves.toEqual([
      '00000000-0000-0000-0000-000000000001',
      '00000000-0000-0000-0000-000000000002',
      '00000000-0000-0000-0000-000000000003',
      '00000000-0000-0000-0000-000000000004',
    ]);
    expect(fetchNextFeed).toHaveBeenCalledTimes(2);
  });

  it('stops prefetching when /next reports the inventory is exhausted', async () => {
    const currentItems = [
      makeFeedItem('1'),
      makeFeedItem('2'),
      makeFeedItem('3'),
    ];
    const fetchNextFeed = vi.fn().mockResolvedValue({
      item: null,
      emptyReason: 'session_exhausted',
    });

    await expect(
      appendNextFeedItems({
        currentItems,
        fetchNextFeed,
        recentItemIds: [],
      }),
    ).resolves.toEqual(currentItems);
    expect(fetchNextFeed).toHaveBeenCalledTimes(1);
  });
});
