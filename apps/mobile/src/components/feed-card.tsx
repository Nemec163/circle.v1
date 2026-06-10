import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Feather from '@expo/vector-icons/Feather';
import Constants from 'expo-constants';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Image,
  ImageBackground,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { FeedItem } from '@circle/contracts';
import { colors, motion, shape, typography } from '@circle/design-tokens';

import { useRuntimeConfig } from '../hooks/use-runtime-config';
import { mobileApiClient } from '../lib/circle-api-client';
import {
  isFeedSoundEnabled,
  subscribeFeedSound,
  toggleFeedSound,
} from '../lib/feed-sound';
import { triggerImpact, triggerNotification } from '../lib/haptics';
import {
  shouldShowFeedVideoBuffering,
  supportsNativeFeedPlayback,
  type FeedVideoPlayerStatus,
} from '../lib/video-runtime';
import {
  FEED_DOUBLE_TAP_WINDOW_MS,
  resolveFeedTapGesture,
} from '../lib/feed-tap-gesture';
import { getBottomNavContentInset } from './bottom-nav';
import { GlassSurface } from './glass-surface';
import { Icon } from './mobile-chrome';
import { ReportSheet } from './report-sheet';

type FeedCardProps = {
  canRequestNext?: boolean;
  item: FeedItem;
  onCreatorHidden?: (creatorId: string) => void;
  onRequestNext?: () => void;
  shouldPlay: boolean;
  shouldMountPlayer: boolean;
  useFallbackPlayback: boolean;
};

type FeedReaction = 'liked' | 'disliked' | null;
type ViewerModerationStatus = NonNullable<
  NonNullable<FeedItem['viewerContext']>['moderationStatus']
>;
type SharePayload = {
  message: string;
  title: string;
  url: string;
};

const EMPTY_REPORT_REASONS: string[] = [];

export function FeedCard({
  canRequestNext = false,
  item,
  onCreatorHidden,
  onRequestNext,
  shouldPlay,
  shouldMountPlayer,
  useFallbackPlayback,
}: FeedCardProps) {
  const [reaction, setReaction] = useState<FeedReaction>(null);
  const [reactionHint, setReactionHint] = useState<FeedReaction>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [playToggleOverlay, setPlayToggleOverlay] = useState<
    'play' | 'pause' | null
  >(null);
  const [feedSoundEnabled, setFeedSoundEnabledState] = useState(() =>
    isFeedSoundEnabled(),
  );
  const [soundOverlayEnabled, setSoundOverlayEnabled] = useState<
    boolean | null
  >(null);
  const insets = useSafeAreaInsets();
  const pendingTapTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const lastTapAtRef = useRef<number | null>(null);
  const playOverlayFadeTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const soundOverlayFadeTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const reactionHintTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const shareNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const reactionBadgeProgress = useRef(new Animated.Value(0)).current;
  const playOverlayOpacity = useRef(new Animated.Value(0)).current;
  const soundOverlayOpacity = useRef(new Animated.Value(0)).current;
  const { height } = useWindowDimensions();
  const { data: runtimeConfig } = useRuntimeConfig(true);
  const reportingEnabled = runtimeConfig?.features.reportingEnabled === true;
  const reportReasons =
    runtimeConfig?.moderation.reportReasons ?? EMPTY_REPORT_REASONS;
  const source = useFallbackPlayback
    ? (item.fallbackPlaybackUrl ?? item.playbackUrl)
    : item.playbackUrl;
  const canUseNativePlayback = supportsNativeFeedPlayback({
    appOwnership: Constants.appOwnership,
    source,
  });
  const playableSource = canUseNativePlayback ? source : null;
  const [failedPlaybackSource, setFailedPlaybackSource] = useState<
    string | null
  >(null);
  const posterSource = item.posterUrl ? { uri: item.posterUrl } : undefined;
  const publishedAgo = useMemo(
    () => formatRelativeTime(item.publishedAt),
    [item.publishedAt],
  );
  const caption = item.caption?.trim();
  const creatorName = item.creator.displayName ?? 'circle creator';
  const avatarLabel = creatorName.trim().charAt(0).toLowerCase() || 'c';
  const viewerStatusLabel = getViewerStatusLabel(
    item.viewerContext?.moderationStatus,
  );
  const canHideCreator = item.viewerContext?.relation !== 'own_upload';
  const railTop = Math.max(insets.top + 120, height * 0.38);

  useEffect(() => {
    if (pendingTapTimeoutRef.current) {
      clearTimeout(pendingTapTimeoutRef.current);
      pendingTapTimeoutRef.current = null;
    }
    if (playOverlayFadeTimeoutRef.current) {
      clearTimeout(playOverlayFadeTimeoutRef.current);
      playOverlayFadeTimeoutRef.current = null;
    }
    if (soundOverlayFadeTimeoutRef.current) {
      clearTimeout(soundOverlayFadeTimeoutRef.current);
      soundOverlayFadeTimeoutRef.current = null;
    }

    lastTapAtRef.current = null;
    setFailedPlaybackSource(null);
    setIsManuallyPaused(false);
    setActionsOpen(false);
    setReportSheetOpen(false);
    setPlayToggleOverlay(null);
    setSoundOverlayEnabled(null);
  }, [item.id, playableSource]);

  const handlePlaybackError = useCallback(() => {
    if (playableSource) {
      setFailedPlaybackSource(playableSource);
    }
  }, [playableSource]);

  const shouldRenderPlayer =
    Boolean(playableSource) &&
    shouldMountPlayer &&
    failedPlaybackSource !== playableSource;
  const shouldPlayMedia = shouldPlay && !reportSheetOpen && !isManuallyPaused;
  const reactionBadgeAnimatedStyle = useMemo(
    () => ({
      opacity: reactionBadgeProgress.interpolate({
        inputRange: [0, 0.34, 1],
        outputRange: [0, 1, 1],
      }),
      transform: [
        {
          scale: reactionBadgeProgress.interpolate({
            inputRange: [0, 0.72, 1],
            outputRange: [0.78, 1.08, 1],
          }),
        },
        {
          translateY: reactionBadgeProgress.interpolate({
            inputRange: [0, 1],
            outputRange: [10, 0],
          }),
        },
      ],
    }),
    [reactionBadgeProgress],
  );

  useEffect(() => {
    return () => {
      if (pendingTapTimeoutRef.current) {
        clearTimeout(pendingTapTimeoutRef.current);
      }
      if (playOverlayFadeTimeoutRef.current) {
        clearTimeout(playOverlayFadeTimeoutRef.current);
      }
      if (soundOverlayFadeTimeoutRef.current) {
        clearTimeout(soundOverlayFadeTimeoutRef.current);
      }
      if (reactionHintTimeoutRef.current) {
        clearTimeout(reactionHintTimeoutRef.current);
      }
      if (shareNoticeTimeoutRef.current) {
        clearTimeout(shareNoticeTimeoutRef.current);
      }

      playOverlayOpacity.stopAnimation();
      soundOverlayOpacity.stopAnimation();
    };
  }, [playOverlayOpacity, soundOverlayOpacity]);

  useEffect(() => {
    const updateFeedSound = (enabled: boolean) => {
      setFeedSoundEnabledState(enabled);
    };

    updateFeedSound(isFeedSoundEnabled());

    return subscribeFeedSound(updateFeedSound);
  }, []);

  useEffect(() => {
    if (!reactionHint) {
      reactionBadgeProgress.setValue(0);
      return;
    }

    reactionBadgeProgress.stopAnimation();
    reactionBadgeProgress.setValue(0);
    Animated.spring(reactionBadgeProgress, {
      bounciness: 9,
      speed: 18,
      toValue: 1,
      useNativeDriver: true,
    }).start();
  }, [reactionBadgeProgress, reactionHint]);

  const commitReaction = useCallback(
    (nextReaction: Exclude<FeedReaction, null>) => {
      void triggerImpact('light');
      setReaction((currentReaction) =>
        currentReaction === nextReaction ? null : nextReaction,
      );
      setReactionHint(nextReaction);

      if (reactionHintTimeoutRef.current) {
        clearTimeout(reactionHintTimeoutRef.current);
      }

      reactionHintTimeoutRef.current = setTimeout(() => {
        setReactionHint(null);
      }, 850);
    },
    [],
  );

  const showPlayToggleOverlay = useCallback(
    (nextPaused: boolean) => {
      setPlayToggleOverlay(nextPaused ? 'pause' : 'play');

      if (playOverlayFadeTimeoutRef.current) {
        clearTimeout(playOverlayFadeTimeoutRef.current);
      }

      playOverlayOpacity.stopAnimation();
      playOverlayOpacity.setValue(1);
      playOverlayFadeTimeoutRef.current = setTimeout(() => {
        playOverlayFadeTimeoutRef.current = null;
        Animated.timing(playOverlayOpacity, {
          duration: 520,
          toValue: 0,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) {
            setPlayToggleOverlay(null);
          }
        });
      }, 80);
    },
    [playOverlayOpacity],
  );

  const toggleManualPlayback = useCallback(() => {
    setIsManuallyPaused((currentPaused) => {
      const nextPaused = !currentPaused;
      const announcement = nextPaused ? 'Video paused' : 'Video playing';

      showPlayToggleOverlay(nextPaused);
      AccessibilityInfo.announceForAccessibility(announcement);

      return nextPaused;
    });
  }, [showPlayToggleOverlay]);

  const showSoundToggleOverlay = useCallback(
    (enabled: boolean) => {
      setSoundOverlayEnabled(enabled);

      if (soundOverlayFadeTimeoutRef.current) {
        clearTimeout(soundOverlayFadeTimeoutRef.current);
      }

      soundOverlayOpacity.stopAnimation();
      soundOverlayOpacity.setValue(1);
      soundOverlayFadeTimeoutRef.current = setTimeout(() => {
        soundOverlayFadeTimeoutRef.current = null;
        Animated.timing(soundOverlayOpacity, {
          duration: 220,
          toValue: 0,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) {
            setSoundOverlayEnabled(null);
          }
        });
      }, 580);
    },
    [soundOverlayOpacity],
  );

  const handleToggleFeedSound = useCallback(() => {
    const enabled = toggleFeedSound();

    showSoundToggleOverlay(enabled);
  }, [showSoundToggleOverlay]);

  const handleVideoTap = useCallback(() => {
    if (reportSheetOpen) {
      return;
    }

    const decision = resolveFeedTapGesture(lastTapAtRef.current, Date.now());

    if (decision.kind === 'double-tap') {
      if (pendingTapTimeoutRef.current) {
        clearTimeout(pendingTapTimeoutRef.current);
        pendingTapTimeoutRef.current = null;
      }

      lastTapAtRef.current = null;
      commitReaction('liked');
      return;
    }

    lastTapAtRef.current = decision.tapAtMs;

    if (pendingTapTimeoutRef.current) {
      clearTimeout(pendingTapTimeoutRef.current);
    }

    pendingTapTimeoutRef.current = setTimeout(() => {
      pendingTapTimeoutRef.current = null;
      lastTapAtRef.current = null;
      toggleManualPlayback();
    }, FEED_DOUBLE_TAP_WINDOW_MS);
  }, [commitReaction, reportSheetOpen, toggleManualPlayback]);

  const showShareNotice = useCallback((message: string) => {
    setShareNotice(message);

    if (shareNoticeTimeoutRef.current) {
      clearTimeout(shareNoticeTimeoutRef.current);
    }

    shareNoticeTimeoutRef.current = setTimeout(() => {
      setShareNotice(null);
    }, 2600);
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 28 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx > 48) {
            commitReaction('liked');
            return;
          }

          if (gesture.dx < -48) {
            commitReaction('disliked');
          }
        },
        onPanResponderTerminationRequest: () => true,
      }),
    [commitReaction],
  );

  const shareCircle = useCallback(async () => {
    const sharePayload: SharePayload = {
      message: [
        caption ? `"${caption}"` : 'Watch this Circle.',
        item.playbackUrl,
      ].join('\n'),
      title: 'Circle',
      url: item.playbackUrl,
    };

    if (Platform.OS === 'web') {
      await shareCircleOnWeb(sharePayload, showShareNotice);
      return;
    }

    try {
      await Share.share(sharePayload);
    } catch (error) {
      showShareNotice(
        error instanceof Error ? error.message : 'Share unavailable',
      );
    }
  }, [caption, item.playbackUrl, showShareNotice]);

  const openMoreActions = useCallback(() => {
    setActionsOpen((current) => !current);
  }, []);

  useEffect(() => {
    if (!reportingEnabled && reportSheetOpen) {
      setReportSheetOpen(false);
    }
  }, [reportSheetOpen, reportingEnabled]);

  const passCircle = useCallback(() => {
    setActionsOpen(false);
    commitReaction('disliked');
  }, [commitReaction]);

  const shareFromActions = useCallback(() => {
    setActionsOpen(false);
    void shareCircle();
  }, [shareCircle]);

  const openReportSheet = useCallback(() => {
    if (!reportingEnabled) {
      return;
    }

    setActionsOpen(false);
    setReportSheetOpen(true);
  }, [reportingEnabled]);

  const hideCreator = useCallback(async () => {
    if (!reportingEnabled || !canHideCreator) {
      return;
    }

    setActionsOpen(false);
    try {
      await mobileApiClient.hideFeedCreator(item.creator.id);
      onCreatorHidden?.(item.creator.id);
      void triggerNotification('success');
      showShareNotice('Creator hidden.');
    } catch (error) {
      showShareNotice(
        error instanceof Error ? error.message : 'Could not hide creator.',
      );
    }
  }, [
    canHideCreator,
    item.creator.id,
    onCreatorHidden,
    reportingEnabled,
    showShareNotice,
  ]);

  const submitReport = useCallback(
    async (body: { reason: string; details?: string }) => {
      await mobileApiClient.submitReport({
        videoAssetId: item.id,
        ...body,
      });
      void triggerNotification('success');
      setReportSheetOpen(false);
      showShareNotice('Report sent. Thank you.');
    },
    [item.id, showShareNotice],
  );

  const requestNextCircle = useCallback(() => {
    if (!canRequestNext) {
      return;
    }

    void triggerImpact('light');
    onRequestNext?.();
  }, [canRequestNext, onRequestNext]);

  const reactionStatus =
    reaction === 'liked' ? 'Liked' : reaction === 'disliked' ? 'Passed' : null;
  const mediaContent =
    playableSource && shouldRenderPlayer ? (
      <PlayableVideo
        key={playableSource}
        onPlaybackError={handlePlaybackError}
        shouldPlay={shouldPlayMedia}
        source={playableSource}
      />
    ) : !canUseNativePlayback ? (
      <ExpoGoPlaybackNotice />
    ) : (
      <PlaybackPlaceholder />
    );

  return (
    <View style={styles.card} testID="feed.card">
      <View pointerEvents="none" style={styles.mediaLayer}>
        {posterSource ? (
          <ImageBackground
            imageStyle={styles.posterImage}
            source={posterSource}
            style={styles.video}
          >
            {mediaContent}
          </ImageBackground>
        ) : (
          mediaContent
        )}
      </View>

      <Pressable
        {...panResponder.panHandlers}
        accessibilityHint="Double tap to like this circle."
        accessibilityLabel={isManuallyPaused ? 'Play video' : 'Pause video'}
        accessibilityLiveRegion="polite"
        accessibilityRole="button"
        onPress={handleVideoTap}
        style={styles.videoGestureLayer}
        testID="feed.video-toggle"
      />

      {playToggleOverlay ? (
        <Animated.View
          accessible
          accessibilityLabel={
            playToggleOverlay === 'pause' ? 'Video paused' : 'Video playing'
          }
          pointerEvents="none"
          style={[
            styles.centerGlyphOverlay,
            { opacity: playOverlayOpacity },
          ]}
        >
          <GlassSurface
            dimUnderlay
            shape="capsule"
            style={StyleSheet.absoluteFill}
            variant="clear"
          />
          <PlaybackGlyph name={playToggleOverlay} />
        </Animated.View>
      ) : null}

      {soundOverlayEnabled !== null ? (
        <Animated.View
          accessible
          accessibilityLabel={getFeedSoundAccessibilityLabel(
            soundOverlayEnabled,
          )}
          pointerEvents="none"
          style={[
            styles.centerGlyphOverlay,
            { opacity: soundOverlayOpacity },
          ]}
          testID="feed.sound-toggle-overlay"
        >
          <GlassSurface
            dimUnderlay
            shape="capsule"
            style={StyleSheet.absoluteFill}
            variant="clear"
          />
          <Icon
            color={colors.textPrimary}
            filled
            name={soundOverlayEnabled ? 'volume_2' : 'volume_x'}
            size={24}
          />
        </Animated.View>
      ) : null}

      <View
        style={[
          styles.soundButtonWrap,
          { top: Math.max(insets.top, 12) + 12 },
        ]}
      >
        <GlassCircleButton
          accessibilityLabel={getFeedSoundAccessibilityLabel(feedSoundEnabled)}
          icon={feedSoundEnabled ? 'volume_2' : 'volume_x'}
          onPress={handleToggleFeedSound}
          testID="feed.sound-toggle"
        />
      </View>

      <View style={[styles.actionRail, { top: railTop }]}>
        <GlassCircleButton
          accessibilityLabel={
            reaction === 'liked' ? 'Remove like' : 'Like this circle'
          }
          accessibilityState={{ selected: reaction === 'liked' }}
          filled={reaction === 'liked'}
          icon="heart"
          onPress={() => commitReaction('liked')}
          testID="feed.react"
        />
        <View style={styles.moreWrap}>
          <GlassCircleButton
            accessibilityLabel="Open circle actions"
            accessibilityState={{ expanded: actionsOpen }}
            icon="more"
            onPress={openMoreActions}
            testID="feed.more"
          />
          {actionsOpen ? (
            <View style={styles.actionMenu} testID="feed.action-menu">
              <Pressable
                accessibilityLabel="Share this circle"
                accessibilityRole="button"
                onPress={shareFromActions}
                style={({ pressed }) => [
                  styles.actionMenuItem,
                  pressed && styles.pressed,
                ]}
                testID="feed.action-share"
              >
                <Icon name="share" size={17} />
                <Text style={styles.actionMenuText}>Share</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={
                  reaction === 'disliked' ? 'Undo pass' : 'Pass this circle'
                }
                accessibilityRole="button"
                onPress={passCircle}
                style={({ pressed }) => [
                  styles.actionMenuItem,
                  pressed && styles.pressed,
                ]}
                testID="feed.action-pass"
              >
                <Icon name="thumbs_down" size={17} />
                <Text style={styles.actionMenuText}>
                  {reaction === 'disliked' ? 'Undo pass' : 'Pass'}
                </Text>
              </Pressable>
              {reportingEnabled ? (
                <>
                  {canHideCreator ? (
                    <Pressable
                      accessibilityLabel="Hide this creator"
                      accessibilityRole="button"
                      onPress={() => {
                        void hideCreator();
                      }}
                      style={({ pressed }) => [
                        styles.actionMenuItem,
                        pressed && styles.pressed,
                      ]}
                      testID="feed.action-hide-creator"
                    >
                      <Icon name="person_remove" size={17} />
                      <Text style={styles.actionMenuText}>Hide creator</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityLabel="Report this circle"
                    accessibilityRole="button"
                    onPress={openReportSheet}
                    style={({ pressed }) => [
                      styles.actionMenuItem,
                      pressed && styles.pressed,
                    ]}
                    testID="feed.action-report"
                  >
                    <Icon name="shield" size={17} />
                    <Text style={styles.actionMenuText}>Report</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {reactionHint ? (
        <Animated.View
          style={[
            styles.reactionBadge,
            reactionHint === 'disliked' && styles.reactionBadgeMuted,
            reactionBadgeAnimatedStyle,
          ]}
        >
          <Icon
            color={colors.backgroundMedia}
            filled
            name={reactionHint === 'liked' ? 'heart' : 'thumbs_down'}
            size={20}
          />
          <Text style={styles.reactionBadgeText}>
            {reactionHint === 'liked' ? 'Liked' : 'Passed'}
          </Text>
        </Animated.View>
      ) : null}

      <View
        pointerEvents="box-none"
        style={[
          styles.metadataWrap,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
      >
        <View pointerEvents="none" style={styles.metadataScrim}>
          <View style={styles.metadataScrimBottom} />
          <View style={styles.metadataScrimMiddle} />
          <View style={styles.metadataScrimTop} />
        </View>
        <View style={styles.metadataContent}>
          <View style={styles.metadataRow}>
            <View style={styles.avatar}>
              {item.posterUrl ? (
                <Image
                  source={{ uri: item.posterUrl }}
                  style={styles.avatarImage}
                />
              ) : (
                <Text style={styles.avatarText}>{avatarLabel}</Text>
              )}
            </View>
            <View style={styles.metaBlock}>
              <Text numberOfLines={1} style={styles.creator}>
                {creatorName}
              </Text>
              <Text style={styles.time}>{publishedAgo}</Text>
            </View>
            <Pressable
              accessibilityLabel={
                canRequestNext ? 'Next circle' : 'No more queued circles'
              }
              accessibilityRole="button"
              accessibilityState={{ disabled: !canRequestNext }}
              disabled={!canRequestNext}
              onPress={requestNextCircle}
              style={({ pressed }) => [
                styles.nextControl,
                !canRequestNext && styles.nextControlDisabled,
                pressed && styles.pressed,
              ]}
              testID="feed.next"
            >
              <Text style={styles.nextControlText}>Next circle</Text>
              <Icon name="chevronDown" size={19} />
            </Pressable>
          </View>

          {viewerStatusLabel ? (
            <Text style={styles.ownerStatusText}>{viewerStatusLabel}</Text>
          ) : null}
          {caption ? <Text style={styles.caption}>{caption}</Text> : null}
          {reactionStatus || shareNotice ? (
            <View style={styles.statusRow}>
              {reactionStatus ? (
                <Text style={styles.statusText} testID="feed.reaction-state">
                  {reactionStatus}
                </Text>
              ) : null}
              {shareNotice ? (
                <Text style={styles.statusText} testID="feed.share-state">
                  {shareNotice}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
      <ReportSheet
        onCancel={() => {
          setReportSheetOpen(false);
        }}
        onSubmit={submitReport}
        reportReasons={reportReasons}
        visible={reportSheetOpen}
      />
    </View>
  );
}

async function shareCircleOnWeb(
  sharePayload: SharePayload,
  showShareNotice: (message: string) => void,
) {
  showShareNotice('Share link ready');

  const webNavigator = globalThis.navigator as
    | {
        clipboard?: { writeText?: (text: string) => Promise<void> };
      }
    | undefined;

  if (typeof webNavigator?.clipboard?.writeText === 'function') {
    try {
      await webNavigator.clipboard.writeText(sharePayload.message);
      showShareNotice('Link copied');
    } catch {
      // The visible fallback is already shown.
    }
  }
}

function GlassCircleButton({
  accessibilityLabel,
  accessibilityState,
  filled = false,
  icon,
  onPress,
  testID,
}: {
  accessibilityLabel: string;
  accessibilityState?: {
    disabled?: boolean;
    expanded?: boolean;
    selected?: boolean;
  };
  filled?: boolean;
  icon: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={accessibilityState ?? {}}
      onPress={onPress}
      style={({ pressed }) => [
        styles.glassCircleButton,
        pressed && styles.pressed,
      ]}
      testID={testID}
    >
      <GlassSurface
        dimUnderlay
        pointerEvents="none"
        shape="capsule"
        style={StyleSheet.absoluteFill}
        variant="clear"
      />
      <Icon filled={filled} name={icon} size={22} />
    </Pressable>
  );
}

function PlaybackGlyph({ name }: { name: 'play' | 'pause' }) {
  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        colors={colors.textPrimary}
        name={(name === 'play' ? 'play.fill' : 'pause.fill') as SFSymbol}
        resizeMode="scaleAspectFit"
        size={28}
        tintColor={colors.textPrimary}
        type="monochrome"
        weight="semibold"
      />
    );
  }

  return (
    <Feather
      color={colors.textPrimary}
      name={name}
      size={28}
      style={styles.playbackFallbackGlyph}
    />
  );
}

function PlayableVideo({
  onPlaybackError,
  shouldPlay,
  source,
}: {
  onPlaybackError: () => void;
  shouldPlay: boolean;
  source: string;
}) {
  const player = useVideoPlayer(source, (player) => {
    player.loop = true;
    player.muted = !isFeedSoundEnabled();
    player.staysActiveInBackground = false;
    player.showNowPlayingNotification = false;
  });
  const [playerStatus, setPlayerStatus] = useState<FeedVideoPlayerStatus>(
    player.status,
  );
  const showBuffering = shouldShowFeedVideoBuffering({
    shouldPlay,
    status: playerStatus,
  });

  useEffect(() => {
    const updatePlayerSound = (enabled: boolean) => {
      player.muted = !enabled;
    };

    updatePlayerSound(isFeedSoundEnabled());

    return subscribeFeedSound(updatePlayerSound);
  }, [player]);

  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      setPlayerStatus(status);

      if (status === 'error') {
        onPlaybackError();
      }
    });

    if (player.status === 'error') {
      onPlaybackError();
    }

    return () => {
      subscription.remove();
    };
  }, [onPlaybackError, player]);

  useEffect(() => {
    const subscription = player.addListener('sourceLoad', () => {
      setPlayerStatus('readyToPlay');
    });

    return () => {
      subscription.remove();
    };
  }, [player]);

  useEffect(() => {
    const pause = () => {
      try {
        player.pause();
      } catch {
        // The player may already be tearing down during rapid route changes.
      }
    };

    if (shouldPlay) {
      let playAttempt: unknown;

      try {
        playAttempt = player.play() as unknown;
      } catch {
        onPlaybackError();
        return pause;
      }

      if (
        playAttempt &&
        typeof (playAttempt as Promise<void>).catch === 'function'
      ) {
        (playAttempt as Promise<void>).catch(() => {
          onPlaybackError();
        });
      }

      return pause;
    }

    pause();
  }, [onPlaybackError, player, shouldPlay]);

  return (
    <View style={styles.video}>
      <VideoView
        player={player}
        style={styles.video}
        nativeControls={false}
        allowsVideoFrameAnalysis={false}
        contentFit="cover"
      />
      {showBuffering ? (
        <View
          accessibilityLabel="Loading video"
          accessibilityRole="progressbar"
          pointerEvents="none"
          style={styles.bufferingOverlay}
          testID="feed.video-buffering"
        >
          <View style={styles.bufferingIndicator}>
            <ActivityIndicator color={colors.textPrimary} size="small" />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function PlaybackPlaceholder() {
  return (
    <View style={styles.posterFallback}>
      <Text style={styles.posterFallbackText}>Video ready</Text>
    </View>
  );
}

function ExpoGoPlaybackNotice() {
  return (
    <View style={styles.posterFallback}>
      <Text style={styles.posterFallbackText}>Preview only in Expo Go</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.backgroundMedia,
    overflow: 'hidden',
  },
  mediaLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  video: {
    flex: 1,
    height: '100%',
    width: '100%',
  },
  posterImage: {
    resizeMode: 'cover',
  },
  videoGestureLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 4,
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  bufferingIndicator: {
    alignItems: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorder,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  posterFallback: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  posterFallbackText: {
    ...typography.caption1,
    color: colors.textPrimary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  centerGlyphOverlay: {
    alignItems: 'center',
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    left: '50%',
    marginLeft: -32,
    marginTop: -32,
    overflow: 'hidden',
    position: 'absolute',
    top: '50%',
    width: 64,
    zIndex: 22,
  },
  playbackFallbackGlyph: {
    opacity: 0.96,
  },
  soundButtonWrap: {
    position: 'absolute',
    right: 16,
    zIndex: 20,
  },
  glassCircleButton: {
    alignItems: 'center',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    width: 44,
  },
  actionRail: {
    gap: 12,
    position: 'absolute',
    right: 16,
    zIndex: 20,
  },
  moreWrap: {
    alignItems: 'flex-end',
    position: 'relative',
    zIndex: 22,
  },
  actionMenu: {
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.compactRadius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    padding: 6,
    position: 'absolute',
    right: 52,
    top: 0,
    width: 148,
    zIndex: 30,
  },
  actionMenuItem: {
    alignItems: 'center',
    borderRadius: shape.compactRadius,
    flexDirection: 'row',
    gap: 9,
    minHeight: 44,
    paddingHorizontal: 10,
  },
  actionMenuText: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  reactionBadge: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.pillRadius,
    flexDirection: 'row',
    gap: 8,
    left: '50%',
    marginLeft: -52,
    paddingHorizontal: 14,
    paddingVertical: 10,
    pointerEvents: 'none',
    position: 'absolute',
    top: '42%',
    zIndex: 21,
  },
  reactionBadgeMuted: {
    backgroundColor: colors.surface3,
  },
  reactionBadgeText: {
    ...typography.footnote,
    color: colors.backgroundMedia,
    fontWeight: '600',
  },
  metadataWrap: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    zIndex: 15,
  },
  metadataScrim: {
    bottom: 0,
    height: 280,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  metadataScrimBottom: {
    backgroundColor: colors.scrimSoft,
    bottom: 0,
    height: 156,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  metadataScrimMiddle: {
    backgroundColor: colors.scrimStrong,
    bottom: 112,
    height: 112,
    left: 0,
    opacity: 0.24,
    position: 'absolute',
    right: 0,
  },
  metadataScrimTop: {
    backgroundColor: colors.scrimStrong,
    bottom: 212,
    height: 68,
    left: 0,
    opacity: 0.08,
    position: 'absolute',
    right: 0,
  },
  metadataContent: {
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 96,
  },
  metadataRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 44,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colors.surfaceOverlay,
    borderColor: colors.glassBorder,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 36,
  },
  avatarText: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  avatarImage: {
    height: '100%',
    width: '100%',
  },
  metaBlock: {
    flex: 1,
    gap: 1,
    minWidth: 0,
  },
  creator: {
    ...typography.headline,
    color: colors.textPrimary,
  },
  time: {
    ...typography.caption1,
    color: colors.textSecondary,
  },
  nextControl: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 116,
    paddingHorizontal: 8,
  },
  nextControlDisabled: {
    opacity: 0.38,
  },
  nextControlText: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  caption: {
    ...typography.subheadline,
    color: colors.textPrimary,
    maxWidth: 340,
  },
  ownerStatusText: {
    ...typography.caption1,
    color: colors.textPrimary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    minHeight: 20,
  },
  statusText: {
    ...typography.caption1,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: motion.pressScale }],
  },
});

function formatRelativeTime(value: string) {
  const publishedAt = new Date(value).getTime();
  const deltaSeconds = Math.max(
    0,
    Math.floor((Date.now() - publishedAt) / 1000),
  );

  if (deltaSeconds < 60) {
    return `${deltaSeconds || 1}s ago`;
  }

  const deltaMinutes = Math.floor(deltaSeconds / 60);

  if (deltaMinutes < 60) {
    return `${deltaMinutes}m ago`;
  }

  const deltaHours = Math.floor(deltaMinutes / 60);

  if (deltaHours < 24) {
    return `${deltaHours}h ago`;
  }

  return `${Math.floor(deltaHours / 24)}d ago`;
}

function getFeedSoundAccessibilityLabel(enabled: boolean) {
  return enabled ? 'Turn off sound' : 'Turn on sound';
}

function getViewerStatusLabel(
  moderationStatus: ViewerModerationStatus | undefined,
) {
  switch (moderationStatus) {
    case 'published':
      return 'Published';
    case 'under_review':
      return 'Under review';
    case 'rejected':
      return 'Rejected';
    default:
      return null;
  }
}
