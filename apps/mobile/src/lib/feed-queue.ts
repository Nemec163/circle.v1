import type { FeedItem } from '@circle/contracts';

export const FEED_PREFETCH_THRESHOLD = 3;
export const FEED_RECENT_HISTORY_LIMIT = 6;
export const FEED_PLAYER_WINDOW_RADIUS = 1;

export function rememberFeedItem(
  recentItemIds: string[],
  itemId: string | null | undefined,
) {
  if (!itemId) {
    return recentItemIds;
  }

  return [...recentItemIds.filter((id) => id !== itemId), itemId].slice(
    -FEED_RECENT_HISTORY_LIMIT,
  );
}

export function mergeFeedItems(params: {
  currentItems: FeedItem[];
  incomingItems: FeedItem[];
  recentItemIds: string[];
}) {
  const { currentItems, incomingItems, recentItemIds } = params;
  const currentIds = new Set(currentItems.map((item) => item.id));
  const blockedIds = new Set(recentItemIds);
  const uniqueIncomingItems = dedupeFeedItems(incomingItems);
  const nonRepeatingItems = uniqueIncomingItems.filter(
    (item) => !currentIds.has(item.id) && !blockedIds.has(item.id),
  );

  if (nonRepeatingItems.length > 0) {
    return [...currentItems, ...nonRepeatingItems];
  }

  const lastQueuedItemId = currentItems.at(-1)?.id ?? null;
  const cooldownBypassItems = uniqueIncomingItems.filter(
    (item) => !currentIds.has(item.id) && item.id !== lastQueuedItemId,
  );

  if (cooldownBypassItems.length > 0) {
    return [...currentItems, ...cooldownBypassItems];
  }

  return currentItems;
}

export function shouldMountFeedPlayer(index: number, activeIndex: number) {
  return Math.abs(index - activeIndex) <= FEED_PLAYER_WINDOW_RADIUS;
}

export function shouldPrefetchFeed(activeIndex: number, totalItems: number) {
  if (totalItems === 0) {
    return true;
  }

  return totalItems - activeIndex <= FEED_PREFETCH_THRESHOLD;
}

function dedupeFeedItems(items: FeedItem[]) {
  const seenIds = new Set<string>();

  return items.filter((item) => {
    if (seenIds.has(item.id)) {
      return false;
    }

    seenIds.add(item.id);
    return true;
  });
}
