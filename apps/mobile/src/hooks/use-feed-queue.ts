import { useCallback, useEffect, useState } from 'react';

import type { FeedItem } from '@circle/contracts';

import { mobileApiClient } from '../lib/circle-api-client';

type FeedState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export function useFeedQueue(enabled: boolean) {
  const [feedState, setFeedState] = useState<FeedState>('idle');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setFeedState('loading');
    setItems([]);
    setActiveIndex(0);
    setErrorMessage(null);

    if (!enabled) {
      setFeedState('idle');
      return;
    }

    try {
      const response = await mobileApiClient.getFeed();
      setItems(response.items);
      setFeedState(
        response.items.length === 0 &&
          response.emptyReason === 'inventory_empty'
          ? 'empty'
          : 'ready',
      );
      setErrorMessage(null);
    } catch (error) {
      setFeedState('error');
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not load the feed.',
      );
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setFeedState('idle');
      setItems([]);
      setActiveIndex(0);
      setErrorMessage(null);
      return;
    }

    if (feedState === 'idle') {
      void refresh();
    }
  }, [enabled, feedState, refresh]);

  const setViewedIndex = useCallback(async (index: number) => {
    setActiveIndex(index);
  }, []);

  return {
    activeIndex,
    errorMessage,
    feedState,
    items,
    refresh,
    setViewedIndex,
  };
}
