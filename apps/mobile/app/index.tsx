import { useCallback, useMemo, useRef } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { BottomNav } from '../src/components/bottom-nav';
import { FeedCard } from '../src/components/feed-card';
import { useBootstrapSession } from '../src/hooks/use-bootstrap-session';
import { useFeedQueue } from '../src/hooks/use-feed-queue';
import { shouldMountFeedPlayer } from '../src/lib/feed-queue';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function HomeScreen() {
  const { height } = useWindowDimensions();
  const listRef = useRef<FlatList>(null);
  const queryClient = useQueryClient();
  const hydrated = useMobileShellStore((state) => state.hydrated);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const bootstrapSession = useBootstrapSession();
  const configQuery = useRuntimeConfig(hydrated);
  const feedEnabled = configQuery.data?.features.feedEnabled ?? true;
  const useFallbackPlayback =
    configQuery.data?.feed.playbackFallbackPolicy === 'mp4-first';
  const {
    activeIndex,
    errorMessage,
    feedState,
    items,
    refresh,
    setViewedIndex,
  } = useFeedQueue(hydrated && Boolean(sessionToken) && feedEnabled);

  const onMomentumScrollEnd = useCallback(
    async (offsetY: number) => {
      const index = Math.round(offsetY / Math.max(height, 1));
      await setViewedIndex(index);
    },
    [height, setViewedIndex],
  );

  const handleShellRetry = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['bootstrap-session'] });
    await queryClient.invalidateQueries({ queryKey: ['runtime-config'] });
  }, [queryClient]);

  const maintenanceMessage = configQuery.data?.copy.maintenanceMessage;

  const shellState = useMemo(() => {
    if (!hydrated) {
      return 'booting';
    }

    if (!sessionToken && bootstrapSession.isPending) {
      return 'booting';
    }

    if (!sessionToken && bootstrapSession.isError) {
      return 'session-error';
    }

    return 'ready';
  }, [bootstrapSession.isError, bootstrapSession.isPending, hydrated]);

  if (shellState !== 'ready') {
    return (
      <View style={styles.centeredScreen}>
        <Text style={styles.wordmark}>circle</Text>
        <ActivityIndicator color={colors.textPrimary} />
        <Text style={styles.centeredText}>
          {shellState === 'session-error'
            ? 'Could not create your anonymous session.'
            : 'Preparing your circle...'}
        </Text>
        {shellState === 'session-error' ? (
          <Pressable
            onPress={() => void handleShellRetry()}
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (feedState === 'loading' || feedState === 'idle') {
    return (
      <View style={styles.centeredScreen}>
        <Text style={styles.wordmark}>circle</Text>
        <View style={styles.skeletonCircle} />
        <Text style={styles.centeredText}>Preparing your circle...</Text>
        <BottomNav />
      </View>
    );
  }

  if (feedState === 'empty') {
    return (
      <View style={styles.centeredScreen}>
        <Text style={styles.wordmark}>circle</Text>
        <View style={styles.emptyCircle}>
          <Text style={styles.emptyTitle}>No circles yet</Text>
          <Text style={styles.emptyCopy}>
            Seed 30 to 50 clips before external testers so the feed feels alive
            on first open.
          </Text>
        </View>
        <BottomNav />
      </View>
    );
  }

  if (feedState === 'error') {
    return (
      <View style={styles.centeredScreen}>
        <Text style={styles.wordmark}>circle</Text>
        <Text style={styles.centeredText}>
          {errorMessage ?? 'The feed could not load.'}
        </Text>
        <Pressable onPress={() => void refresh()} style={styles.retryButton}>
          <Text style={styles.retryText}>Retry feed</Text>
        </Pressable>
        <BottomNav />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {maintenanceMessage ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{maintenanceMessage}</Text>
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(item) => item.id}
        getItemLayout={(_, index) => ({
          length: height,
          offset: height * index,
          index,
        })}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews
        pagingEnabled
        showsVerticalScrollIndicator={false}
        onMomentumScrollEnd={(event) =>
          void onMomentumScrollEnd(event.nativeEvent.contentOffset.y)
        }
        renderItem={({ item, index }) => (
          <View style={{ height }}>
            <FeedCard
              item={item}
              shouldPlay={index === activeIndex}
              shouldMountPlayer={shouldMountFeedPlayer(index, activeIndex)}
              useFallbackPlayback={useFallbackPlayback}
            />
          </View>
        )}
      />
      <View style={styles.overlayRow}>
        <Text style={styles.overlayText}>Swipe for next</Text>
      </View>
      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centeredScreen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
    paddingHorizontal: 28,
    paddingBottom: 128,
  },
  wordmark: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    textTransform: 'lowercase',
  },
  centeredText: {
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  retryButton: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  retryText: {
    color: colors.background,
    fontWeight: '600',
  },
  skeletonCircle: {
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: colors.surface1,
  },
  emptyCircle: {
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 28,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
  },
  emptyCopy: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  banner: {
    position: 'absolute',
    top: 48,
    left: 20,
    right: 20,
    zIndex: 2,
    borderRadius: 16,
    backgroundColor: colors.surface1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bannerText: {
    color: colors.textPrimary,
    fontSize: 13,
    textAlign: 'center',
  },
  overlayRow: {
    position: 'absolute',
    top: 92,
    right: 24,
    zIndex: 2,
  },
  overlayText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
});
