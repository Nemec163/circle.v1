import { useCallback, useEffect, useRef, useState } from 'react';

import type { FeedItem } from '@circle/contracts';

import { mobileApiClient } from '../lib/circle-api-client';

type FeedState = 'idle' | 'loading' | 'ready' | 'empty' | 'error';

export function useFeedQueue(enabled: boolean) {
  const [feedState, setFeedState] = useState<FeedState>('idle');
  const [items, setItems] = useState<FeedItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requestInFlight = useRef(false);

  const appendNextItem = useCallback(async () => {
    if (!enabled || requestInFlight.current) {
      return;
    }

    requestInFlight.current = true;

    try {
      const response = await mobileApiClient.getNextFeed();

      if (!response.item) {
        if (items.length === 0) {
          setFeedState(
            response.emptyReason === 'inventory_empty' ? 'empty' : 'ready',
          );
        }
        return;
      }

      setItems((currentItems) => {
        if (currentItems.some((item) => item.id === response.item?.id)) {
          return currentItems;
        }

        return [...currentItems, response.item!];
      });
      setFeedState('ready');
      setErrorMessage(null);
    } catch (error) {
      setFeedState(items.length === 0 ? 'error' : 'ready');
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not load the feed.',
      );
    } finally {
      requestInFlight.current = false;
    }
  }, [enabled, items.length]);

  const refresh = useCallback(async () => {
    setFeedState('loading');
    setItems([]);
    setActiveIndex(0);
    setErrorMessage(null);

    if (!enabled) {
      setFeedState('idle');
      return;
    }

    await appendNextItem();
    await appendNextItem();
  }, [appendNextItem, enabled]);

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

  const setViewedIndex = useCallback(
    async (index: number) => {
      setActiveIndex(index);

      if (index >= items.length - 1) {
        await appendNextItem();
      }
    },
    [appendNextItem, items.length],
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
