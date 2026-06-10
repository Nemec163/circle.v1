import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, shape, spacing } from '@circle/design-tokens';

import { getBottomNavContentInset } from '../../src/components/bottom-nav';
import { FeedCard } from '../../src/components/feed-card';
import { SkeletonBlock } from '../../src/components/mobile-skeleton';
import {
  CircleMediaFrame,
  GlassPill,
  Icon,
  IconButton,
  TopNav,
} from '../../src/components/mobile-chrome';
import { useFeedQueue } from '../../src/hooks/use-feed-queue';
import { useRuntimeConfig } from '../../src/hooks/use-runtime-config';
import {
  getNextFeedIndex,
  shouldMountFeedPlayer,
} from '../../src/lib/feed-queue';
import { useMobileShellStore } from '../../src/store/mobile-shell-store';

export default function HomeScreen() {
  const router = useRouter();
  const { focusUploadId } = useLocalSearchParams<{ focusUploadId?: string }>();
  const listRef = useRef<FlatList>(null);
  const [pageHeight, setPageHeight] = useState(0);
  const [screenFocused, setScreenFocused] = useState(true);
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
    isRefreshing,
    items,
    removeCreator,
    refresh,
    setViewedIndex,
  } = useFeedQueue(
    hydrated && Boolean(sessionToken) && feedEnabled,
    sessionToken,
    typeof focusUploadId === 'string' ? focusUploadId : null,
  );

  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);

      return () => {
        setScreenFocused(false);
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (typeof focusUploadId === 'string') {
        void refresh();
      }
    }, [focusUploadId, refresh]),
  );

  const onMomentumScrollEnd = useCallback(
    async (offsetY: number) => {
      const index = Math.round(offsetY / Math.max(pageHeight, 1));
      await setViewedIndex(index);
    },
    [pageHeight, setViewedIndex],
  );

  const onFeedRefresh = useCallback(() => {
    listRef.current?.scrollToOffset({ animated: false, offset: 0 });
    void refresh({ preserveVisibleItems: true });
  }, [refresh]);

  const onRequestNextFeedItem = useCallback(
    (currentIndex: number) => {
      const nextIndex = getNextFeedIndex(currentIndex, items.length);

      if (nextIndex === null) {
        return;
      }

      if (pageHeight > 0) {
        listRef.current?.scrollToOffset({
          animated: true,
          offset: pageHeight * nextIndex,
        });
      } else {
        listRef.current?.scrollToIndex({
          animated: true,
          index: nextIndex,
        });
      }

      void setViewedIndex(nextIndex);
    },
    [items.length, pageHeight, setViewedIndex],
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
            <StateActionButton
              accessibilityLabel="Sign in"
              icon="person"
              label="Sign in"
              onPress={() => router.replace('/auth')}
            />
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
            ? 'Sign in to start watching and recording.'
            : undefined
        }
        title={shellState === 'auth-required' ? 'Sign in' : 'Loading…'}
      />
    );
  }

  if (feedState === 'loading' || feedState === 'idle') {
    return <FeedLoadingScreen />;
  }

  if (feedState === 'empty') {
    return (
      <FeedStateScreen
        action={
          <StateActionButton
            accessibilityLabel="Record a circle"
            icon="video"
            label="Record a circle"
            onPress={() => router.push('/record')}
          />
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
          <StateActionButton
            accessibilityLabel="Retry loading feed"
            icon="refresh"
            label="Try again"
            onPress={() => void refresh()}
          />
        }
        body={<FeedErrorVisual />}
        subtitle={
          errorMessage ??
          'Check your connection, then try again. Your uploads stay available from the uploads tab.'
        }
        title="Feed could not refresh"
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
        removeClippedSubviews={false}
        extraData={activeIndex}
        pagingEnabled
        refreshControl={
          <RefreshControl
            colors={[colors.textPrimary]}
            onRefresh={onFeedRefresh}
            progressBackgroundColor={colors.surface1}
            refreshing={isRefreshing}
            tintColor={colors.textPrimary}
          />
        }
        showsVerticalScrollIndicator={false}
        onMomentumScrollEnd={(event) =>
          void onMomentumScrollEnd(event.nativeEvent.contentOffset.y)
        }
        renderItem={({ item, index }) => (
          <View style={{ height: feedPageHeight }}>
            <FeedCard
              canRequestNext={getNextFeedIndex(index, items.length) !== null}
              item={item}
              onCreatorHidden={removeCreator}
              onRequestNext={() => onRequestNextFeedItem(index)}
              shouldPlay={screenFocused && index === activeIndex}
              shouldMountPlayer={shouldMountFeedPlayer(index, activeIndex)}
              useFallbackPlayback={useFallbackPlayback}
            />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

function FeedLoadingScreen() {
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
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
        accessibilityLabel="Loading feed"
        accessibilityRole="progressbar"
        style={[
          styles.feedSkeletonScreen,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
        testID="screen.feed"
      >
        <View style={styles.feedSkeletonHeader}>
          <SkeletonBlock borderRadius={20} height={40} width={40} />
          <View style={styles.feedSkeletonMeta}>
            <SkeletonBlock height={16} width={136} />
            <SkeletonBlock height={12} width={72} />
          </View>
          <SkeletonBlock borderRadius={18} height={36} width={36} />
        </View>
        <View style={styles.feedSkeletonMediaRow}>
          <CircleMediaFrame size={300}>
            <SkeletonBlock borderRadius={150} height={300} />
          </CircleMediaFrame>
          <View style={styles.feedSkeletonRail}>
            <SkeletonBlock borderRadius={18} height={36} width={36} />
            <SkeletonBlock borderRadius={18} height={36} width={36} />
            <SkeletonBlock borderRadius={18} height={36} width={36} />
          </View>
        </View>
        <View style={styles.feedSkeletonCaption}>
          <SkeletonBlock height={14} width="74%" />
          <SkeletonBlock height={14} width="52%" />
        </View>
      </View>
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

function FeedErrorVisual() {
  return (
    <View style={styles.emptyVisual}>
      <View style={[styles.emptyVisualOuter, styles.errorVisualOuter]} />
      <View style={[styles.emptyVisualMiddle, styles.errorVisualMiddle]} />
      <View style={[styles.emptyVisualInner, styles.errorVisualInner]}>
        <Icon color={colors.textSecondary} name="refresh" size={38} />
      </View>
    </View>
  );
}

function StateActionButton({
  accessibilityLabel,
  icon,
  label,
  onPress,
}: {
  accessibilityLabel: string;
  icon?: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.statePrimaryButton,
        pressed && styles.statePrimaryButtonPressed,
      ]}
    >
      <View style={styles.statePrimaryButtonContent}>
        {icon ? <Icon color={colors.background} name={icon} size={18} /> : null}
        <Text style={styles.statePrimaryButtonText}>{label}</Text>
      </View>
    </Pressable>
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
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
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
        style={[
          styles.centeredScreen,
          styles.nonInteractiveContainer,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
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
    </SafeAreaView>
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
    paddingHorizontal: spacing.screenHorizontal,
    paddingTop: 72,
  },
  nonInteractiveContainer: {
    pointerEvents: 'box-none',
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
  statePrimaryButtonContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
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
  feedSkeletonScreen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    paddingHorizontal: spacing.screenHorizontal,
    paddingTop: 24,
  },
  feedSkeletonHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginBottom: 18,
  },
  feedSkeletonMeta: {
    flex: 1,
    gap: 8,
  },
  feedSkeletonMediaRow: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    position: 'relative',
  },
  feedSkeletonRail: {
    gap: 18,
    position: 'absolute',
    right: 0,
    top: 62,
  },
  feedSkeletonCaption: {
    alignItems: 'center',
    gap: 8,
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
  errorVisualOuter: {
    opacity: 0.18,
  },
  errorVisualMiddle: {
    borderStyle: 'solid',
    opacity: 0.38,
  },
  errorVisualInner: {
    backgroundColor: colors.surfaceOverlay,
    borderStyle: 'solid',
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
});
