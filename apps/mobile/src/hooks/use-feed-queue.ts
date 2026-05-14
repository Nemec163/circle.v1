import { useCallback, useEffect, useRef, useState } from 'react';

import type { FeedItem } from '@circle/contracts';

import { mobileApiClient } from '../lib/circle-api-client';
import {
  appendNextFeedItems,
  rememberFeedItem,
  mergeFeedItems,
  shouldPrefetchFeed,
} from '../lib/feed-queue';
import { retryRequest } from '../lib/request-retry';
import { useMobileShellStore } from '../store/mobile-shell-store';

type FeedState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export function useFeedQueue(
  enabled: boolean,
  sessionKey?: string | null,
  focusUploadId?: string | null,
) {
  const [feedState, setFeedState] = useState<FeedState>('idle');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const prefetchInFlightRef = useRef(false);
  const itemsRef = useRef<FeedItem[]>([]);
  const recentItemIdsRef = useRef<string[]>([]);
  const requestGenerationRef = useRef(0);
  const activeSessionKeyRef = useRef<string | null>(sessionKey ?? null);
  const activeFocusUploadIdRef = useRef<string | null>(focusUploadId ?? null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    if (items.length === 0) {
      if (activeIndex !== 0) {
        setActiveIndex(0);
      }
      return;
    }

    if (activeIndex >= items.length) {
      setActiveIndex(items.length - 1);
    }
  }, [activeIndex, items.length]);

  const refresh = useCallback(async () => {
    const requestGeneration = requestGenerationRef.current + 1;
    requestGenerationRef.current = requestGeneration;
    setFeedState('loading');
    setItems([]);
    itemsRef.current = [];
    useMobileShellStore.getState().setFeedSnapshot([]);
    setActiveIndex(0);
    setErrorMessage(null);
    recentItemIdsRef.current = [];

    if (!enabled) {
      setFeedState('idle');
      return;
    }

    try {
      const response = await retryRequest(() =>
        mobileApiClient.getFeed({ focusUploadId }),
      );

      if (requestGenerationRef.current !== requestGeneration) {
        return;
      }

      const nextItems = mergeFeedItems({
        currentItems: [],
        incomingItems: response.items,
        recentItemIds: recentItemIdsRef.current,
      });

      setItems(nextItems);
      itemsRef.current = nextItems;
      useMobileShellStore.getState().setFeedSnapshot(nextItems);
      recentItemIdsRef.current = rememberFeedItem([], nextItems[0]?.id);
      setFeedState(
        nextItems.length === 0 && response.emptyReason === 'inventory_empty'
          ? 'empty'
          : 'ready',
      );
      setErrorMessage(null);
    } catch (error) {
      if (requestGenerationRef.current !== requestGeneration) {
        return;
      }

      setFeedState('error');
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not load the feed.',
      );
    }
  }, [enabled, focusUploadId, sessionKey]);

  const prefetch = useCallback(async () => {
    if (!enabled || prefetchInFlightRef.current) {
      return;
    }

    prefetchInFlightRef.current = true;
    const requestGeneration = requestGenerationRef.current;

    try {
      const nextItems = await retryRequest(() =>
        appendNextFeedItems({
          currentItems: itemsRef.current,
          fetchNextFeed: () => mobileApiClient.getNextFeed(),
          recentItemIds: recentItemIdsRef.current,
        }),
      );

      if (requestGenerationRef.current !== requestGeneration) {
        return;
      }

      setItems(nextItems);
      itemsRef.current = nextItems;
      useMobileShellStore.getState().setFeedSnapshot(nextItems);
    } catch {
      return;
    } finally {
      prefetchInFlightRef.current = false;
    }
  }, [enabled, sessionKey]);

  useEffect(() => {
    if (!enabled) {
      activeSessionKeyRef.current = sessionKey ?? null;
      activeFocusUploadIdRef.current = focusUploadId ?? null;
      requestGenerationRef.current += 1;
      prefetchInFlightRef.current = false;
      setFeedState('idle');
      setItems([]);
      itemsRef.current = [];
      useMobileShellStore.getState().setFeedSnapshot([]);
      setActiveIndex(0);
      setErrorMessage(null);
      recentItemIdsRef.current = [];
      return;
    }

    const nextSessionKey = sessionKey ?? null;
    const nextFocusUploadId = focusUploadId ?? null;
    if (
      activeSessionKeyRef.current !== nextSessionKey ||
      activeFocusUploadIdRef.current !== nextFocusUploadId
    ) {
      activeSessionKeyRef.current = nextSessionKey;
      activeFocusUploadIdRef.current = nextFocusUploadId;
      requestGenerationRef.current += 1;
      prefetchInFlightRef.current = false;
      setFeedState('idle');
      setItems([]);
      itemsRef.current = [];
      useMobileShellStore.getState().setFeedSnapshot([]);
      setActiveIndex(0);
      setErrorMessage(null);
      recentItemIdsRef.current = [];
      return;
    }

    if (feedState === 'idle') {
      void refresh();
    }
  }, [enabled, feedState, focusUploadId, refresh, sessionKey]);

  useEffect(() => {
    if (
      feedState !== 'ready' ||
      activeIndex === 0 ||
      !shouldPrefetchFeed(activeIndex, items.length)
    ) {
      return;
    }

    void prefetch();
  }, [activeIndex, feedState, items.length, prefetch]);

  const setViewedIndex = useCallback(
    async (index: number) => {
      const boundedIndex = Math.max(0, Math.min(index, items.length - 1));
      setActiveIndex(boundedIndex);
      recentItemIdsRef.current = rememberFeedItem(
        recentItemIdsRef.current,
        items[boundedIndex]?.id,
      );
    },
    [items],
  );

  return {
    activeIndex,
    errorMessage,
    feedState,
    items,
    refresh,
    setViewedIndex,
  };
}
