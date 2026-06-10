import type { FeedItem, FeedResponse } from '@circle/contracts';

const FEED_PREFETCH_THRESHOLD = 3;
const FEED_RECENT_HISTORY_LIMIT = 6;
const FEED_PLAYER_WINDOW_RADIUS = 0;
const FEED_PREFETCH_REQUEST_LIMIT = 3;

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

export function getNextFeedIndex(currentIndex: number, totalItems: number) {
  const boundedCurrentIndex = Math.max(0, Math.floor(currentIndex));
  const boundedTotalItems = Math.max(0, Math.floor(totalItems));
  const nextIndex = boundedCurrentIndex + 1;

  return nextIndex < boundedTotalItems ? nextIndex : null;
}

export function shouldPrefetchFeed(activeIndex: number, totalItems: number) {
  if (totalItems === 0) {
    return true;
  }

  return totalItems - activeIndex <= FEED_PREFETCH_THRESHOLD;
}

export async function appendNextFeedItems(params: {
  currentItems: FeedItem[];
  fetchNextFeed: () => Promise<FeedResponse>;
  maxRequests?: number;
  recentItemIds: string[];
}) {
  const maxRequests = Math.max(
    1,
    params.maxRequests ?? FEED_PREFETCH_REQUEST_LIMIT,
  );
  let nextItems = params.currentItems;

  for (let requestIndex = 0; requestIndex < maxRequests; requestIndex += 1) {
    const response = await params.fetchNextFeed();

    if (!response.item) {
      return nextItems;
    }

    const mergedItems = mergeFeedItems({
      currentItems: nextItems,
      incomingItems: [response.item],
      recentItemIds: params.recentItemIds,
    });

    if (mergedItems.length > nextItems.length) {
      return mergedItems;
    }

    nextItems = mergedItems;
  }

  return nextItems;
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
