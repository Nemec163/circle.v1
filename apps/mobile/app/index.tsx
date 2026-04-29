import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  type GestureResponderEvent,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape, spacing } from '@circle/design-tokens';

import { BottomNav } from '../src/components/bottom-nav';
import { FeedCard } from '../src/components/feed-card';
import {
  CircleMediaFrame,
  GlassPill,
  Icon,
  IconButton,
  TopNav,
} from '../src/components/mobile-chrome';
import { useFeedQueue } from '../src/hooks/use-feed-queue';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { shouldMountFeedPlayer } from '../src/lib/feed-queue';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function HomeScreen() {
  const router = useRouter();
  const listRef = useRef<FlatList>(null);
  const [pageHeight, setPageHeight] = useState(0);
  const hydrated = useMobileShellStore((state) => state.hydrated);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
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
  } = useFeedQueue(
    hydrated && Boolean(sessionToken) && feedEnabled,
    sessionToken,
  );

  const onMomentumScrollEnd = useCallback(
    async (offsetY: number) => {
      const index = Math.round(offsetY / Math.max(pageHeight, 1));
      await setViewedIndex(index);
    },
    [pageHeight, setViewedIndex],
  );

  const maintenanceMessage = configQuery.data?.copy.maintenanceMessage;
  const feedPageHeight = Math.max(pageHeight, 1);

  const shellState = useMemo(() => {
    if (!hydrated) {
      return 'booting';
    }

    if (!sessionToken) {
      return 'auth-required';
    }

    return 'ready';
  }, [hydrated, sessionToken]);

  if (shellState !== 'ready') {
    return (
      <FeedStateScreen
        action={
          shellState === 'auth-required' ? (
            <Pressable
              onPress={() => router.replace('/auth')}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Sign in</Text>
            </Pressable>
          ) : null
        }
        body={
          <CircleMediaFrame size={300}>
            <View style={styles.skeletonCircle}>
              <ActivityIndicator color={colors.textPrimary} />
            </View>
          </CircleMediaFrame>
        }
        subtitle={
          shellState === 'auth-required'
            ? 'Finish sign-in to unlock the feed, recording, uploads, and notifications.'
            : undefined
        }
        title={
          shellState === 'auth-required'
            ? 'Sign in to continue.'
            : 'Preparing your circle...'
        }
      />
    );
  }

  if (feedState === 'loading' || feedState === 'idle') {
    return (
      <FeedStateScreen
        body={
          <CircleMediaFrame size={300}>
            <View style={styles.skeletonCircle}>
              <ActivityIndicator color={colors.textPrimary} />
            </View>
          </CircleMediaFrame>
        }
        title="Preparing your circle..."
      />
    );
  }

  if (feedState === 'empty') {
    return (
      <FeedStateScreen
        action={
          <Pressable
            accessibilityLabel="Record a circle"
            accessibilityRole="button"
            onPress={() => router.push('/record')}
            style={({ pressed }) => [
              styles.statePrimaryButton,
              pressed && styles.statePrimaryButtonPressed,
            ]}
          >
            <Text style={styles.statePrimaryButtonText}>Record a circle</Text>
          </Pressable>
        }
        body={<EmptyFeedVisual />}
        subtitle="Record your first 10-second circle. It shows up here after review."
        title="No circles yet"
      />
    );
  }

  if (feedState === 'error') {
    return (
      <FeedStateScreen
        action={
          <Pressable onPress={() => void refresh()} style={styles.retryButton}>
            <Text style={styles.retryText}>Retry feed</Text>
          </Pressable>
        }
        body={
          <CircleMediaFrame size={300}>
            <View style={styles.emptyCircle}>
              <Icon name="more" size={34} />
            </View>
          </CircleMediaFrame>
        }
        subtitle="Use the explicit retry to restore the feed queue."
        title={errorMessage ?? 'The feed could not load.'}
      />
    );
  }

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.screen}
      testID="screen.feed"
    >
      <TopNav
        right={
          <IconButton
            accessibilityLabel="Open notifications"
            href="/notifications"
            icon="notifications"
            testID="feed.open-notifications"
          />
        }
        wordmark="circle"
      />
      {maintenanceMessage ? (
        <View style={styles.bannerWrap}>
          <GlassPill>
            <Text style={styles.bannerText}>{maintenanceMessage}</Text>
          </GlassPill>
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        data={items}
        testID="feed.list"
        keyExtractor={(item) => item.id}
        getItemLayout={(_, index) => ({
          length: feedPageHeight,
          offset: feedPageHeight * index,
          index,
        })}
        onLayout={(event) => setPageHeight(event.nativeEvent.layout.height)}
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
          <View style={{ height: feedPageHeight }}>
            <FeedCard
              item={item}
              shouldPlay={index === activeIndex}
              shouldMountPlayer={shouldMountFeedPlayer(index, activeIndex)}
              useFallbackPlayback={useFallbackPlayback}
            />
          </View>
        )}
      />
      <View style={styles.hintWrap}>
        <GlassPill>
          <View style={styles.overlayRow}>
            <Icon color={colors.textSecondary} name="chevronDown" size={16} />
            <Text style={styles.overlayText}>Swipe for next</Text>
          </View>
        </GlassPill>
      </View>
      <BottomNav />
    </SafeAreaView>
  );
}

function EmptyFeedVisual() {
  return (
    <View style={styles.emptyVisual}>
      <View style={styles.emptyVisualOuter} />
      <View style={styles.emptyVisualMiddle} />
      <View style={styles.emptyVisualInner}>
        <Icon color={colors.textSecondary} name="video" size={38} />
      </View>
    </View>
  );
}

function FeedStateScreen({
  action,
  body,
  subtitle,
  title,
}: {
  action?: ReactNode;
  body: ReactNode;
  subtitle?: string;
  title: string;
}) {
  const router = useRouter();
  const { height, width } = useWindowDimensions();

  function handleBottomTouch(event: GestureResponderEvent) {
    if (event.nativeEvent.pageY < height - (shape.tabBarHeight + 44)) {
      return;
    }

    const segmentWidth = width / 5;
    const index = Math.floor(
      event.nativeEvent.pageX / Math.max(segmentWidth, 1),
    );

    if (index === 2) {
      router.push('/record');
      return;
    }

    if (index === 1) {
      router.replace('/search');
      return;
    }

    if (index === 3) {
      router.replace('/notifications');
      return;
    }

    if (index >= 4) {
      router.replace('/profile');
      return;
    }

    router.replace('/');
  }

  return (
    <SafeAreaView
      edges={['left', 'right']}
      onTouchEnd={handleBottomTouch}
      style={styles.screen}
    >
      <TopNav
        right={
          <IconButton
            accessibilityLabel="Open notifications"
            href="/notifications"
            icon="notifications"
            testID="feed.open-notifications"
          />
        }
        wordmark="circle"
      />
      <View
        pointerEvents="box-none"
        style={styles.centeredScreen}
        testID="screen.feed"
      >
        {body}
        <View style={styles.stateCopy}>
          <Text style={styles.stateTitle}>{title}</Text>
          {subtitle ? (
            <Text style={styles.centeredText}>{subtitle}</Text>
          ) : null}
        </View>
        {action}
      </View>
      <BottomNav />
      <FeedStateTabHits height={height} router={router} width={width} />
    </SafeAreaView>
  );
}

function FeedStateTabHits({
  height,
  router,
  width,
}: {
  height: number;
  router: ReturnType<typeof useRouter>;
  width: number;
}) {
  const tabs = [
    {
      key: 'feed',
      label: 'Feed',
      onPress: () => router.replace('/'),
    },
    {
      key: 'search',
      label: 'Search',
      onPress: () => router.replace('/search'),
    },
    {
      key: 'record',
      label: 'Record',
      onPress: () => router.push('/record'),
    },
    {
      key: 'notifications',
      label: 'Notifications',
      onPress: () => router.replace('/notifications'),
    },
    {
      key: 'profile',
      label: 'Profile',
      onPress: () => router.replace('/profile'),
    },
  ] as const;

  return (
    <>
      {tabs.map((tab, index) => (
        <Pressable
          accessibilityLabel={tab.label}
          accessibilityRole="button"
          accessible
          collapsable={false}
          key={tab.key}
          onPress={tab.onPress}
          style={[
            styles.feedStateTabHit,
            {
              left: (width / tabs.length) * index,
              top: height * 0.7,
              width: width / tabs.length,
            },
          ]}
          testID={`tab.${tab.key}`}
        >
          <View style={styles.feedStateTabHitFill} />
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centeredScreen: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.background,
    gap: 16,
    justifyContent: 'flex-start',
    paddingBottom: shape.tabBarHeight + 28,
    paddingHorizontal: spacing.screenHorizontal,
    paddingTop: 72,
  },
  stateCopy: {
    alignItems: 'center',
    gap: 10,
    maxWidth: 320,
  },
  stateTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  centeredText: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  retryText: {
    color: colors.background,
    fontWeight: '600',
  },
  statePrimaryButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 220,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  statePrimaryButtonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
  statePrimaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '700',
  },
  skeletonCircle: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surfaceOverlay,
    justifyContent: 'center',
  },
  emptyCircle: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surfaceOverlay,
    justifyContent: 'center',
  },
  emptyVisual: {
    alignItems: 'center',
    height: 180,
    justifyContent: 'center',
    width: 180,
  },
  emptyVisualOuter: {
    position: 'absolute',
    borderColor: colors.glassBorder,
    borderRadius: 90,
    borderStyle: 'dashed',
    borderWidth: StyleSheet.hairlineWidth,
    height: 180,
    opacity: 0.26,
    width: 180,
  },
  emptyVisualMiddle: {
    position: 'absolute',
    borderColor: colors.glassBorderStrong,
    borderRadius: 65,
    borderStyle: 'dashed',
    borderWidth: StyleSheet.hairlineWidth,
    height: 130,
    opacity: 0.56,
    width: 130,
  },
  emptyVisualInner: {
    alignItems: 'center',
    borderColor: colors.glassBorderStrong,
    borderRadius: 56,
    borderStyle: 'dashed',
    borderWidth: StyleSheet.hairlineWidth,
    height: 112,
    justifyContent: 'center',
    width: 112,
  },
  bannerWrap: {
    position: 'absolute',
    top: 64,
    left: 20,
    right: 20,
    zIndex: 2,
  },
  bannerText: {
    color: colors.textPrimary,
    fontSize: 13,
    textAlign: 'center',
  },
  hintWrap: {
    position: 'absolute',
    bottom: 96,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  overlayRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
  },
  overlayText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  feedStateTabHit: {
    backgroundColor: 'rgba(255,255,255,0.001)',
    bottom: 0,
    position: 'absolute',
    zIndex: 250,
  },
  feedStateTabHitFill: {
    flex: 1,
  },
});
