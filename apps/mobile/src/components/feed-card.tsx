import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Constants from 'expo-constants';
import {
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
import { colors, motion, shape, spacing } from '@circle/design-tokens';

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
import { getBottomNavContentInset } from './bottom-nav';
import { CircleMediaFrame, GlassPill, Icon } from './mobile-chrome';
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
  const insets = useSafeAreaInsets();
  const reactionHintTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const shareNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const reactionBadgeProgress = useRef(new Animated.Value(0)).current;
  const { height, width } = useWindowDimensions();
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
  const frameSize = Math.min(width - 56, shape.mediaFrameMax, height * 0.42);
  const railRight = Math.max(0, (width - frameSize) / 2 - 4);
  const caption = item.caption?.trim();
  const creatorName = item.creator.displayName ?? 'circle creator';
  const avatarLabel = creatorName.trim().charAt(0).toLowerCase() || 'c';
  const viewerStatusLabel = getViewerStatusLabel(
    item.viewerContext?.moderationStatus,
  );
  const canHideCreator = item.viewerContext?.relation !== 'own_upload';

  useEffect(() => {
    setFailedPlaybackSource(null);
  }, [playableSource]);

  const handlePlaybackError = useCallback(() => {
    if (playableSource) {
      setFailedPlaybackSource(playableSource);
    }
  }, [playableSource]);

  const shouldRenderPlayer =
    Boolean(playableSource) &&
    shouldMountPlayer &&
    failedPlaybackSource !== playableSource;
  const shouldPlayMedia = shouldPlay && !reportSheetOpen;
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
      if (reactionHintTimeoutRef.current) {
        clearTimeout(reactionHintTimeoutRef.current);
      }
      if (shareNoticeTimeoutRef.current) {
        clearTimeout(shareNoticeTimeoutRef.current);
      }
    };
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

  return (
    <View style={styles.card} testID="feed.card">
      {posterSource ? (
        <ImageBackground
          blurRadius={52}
          imageStyle={styles.backdropImage}
          source={posterSource}
          style={styles.backdrop}
        >
          <View style={styles.backdropScrim} />
        </ImageBackground>
      ) : (
        <View style={styles.backdropFallback} />
      )}

      <View
        style={[
          styles.content,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.metaRow}>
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
          </View>
          <View style={styles.moreWrap}>
            <Pressable
              accessibilityLabel="Open circle actions"
              accessibilityRole="button"
              accessibilityState={{ expanded: actionsOpen }}
              onPress={openMoreActions}
              style={({ pressed }) => [
                styles.morePill,
                pressed && styles.pressed,
              ]}
              testID="feed.more"
            >
              <Icon name="more" />
            </Pressable>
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

        <View style={styles.mediaWrap} {...panResponder.panHandlers}>
          <CircleMediaFrame size={frameSize}>
            {item.posterUrl ? (
              <ImageBackground
                source={{ uri: item.posterUrl }}
                style={styles.video}
                imageStyle={{
                  borderRadius: frameSize / 2,
                }}
              >
                {playableSource && shouldRenderPlayer ? (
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
                )}
              </ImageBackground>
            ) : playableSource && shouldRenderPlayer ? (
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
            )}
          </CircleMediaFrame>

          {reactionHint ? (
            <Animated.View
              style={[
                styles.reactionBadge,
                reactionHint === 'disliked' && styles.reactionBadgeMuted,
                reactionBadgeAnimatedStyle,
              ]}
            >
              <Icon
                color={colors.background}
                filled
                name={reactionHint === 'liked' ? 'heart' : 'thumbs_down'}
                size={20}
              />
              <Text style={styles.reactionBadgeText}>
                {reactionHint === 'liked' ? 'Liked' : 'Passed'}
              </Text>
            </Animated.View>
          ) : null}

          <View style={[styles.actionRail, { right: railRight }]}>
            <View style={styles.railButton}>
              <Icon name="watch" />
              <Text style={styles.railLabel}>
                {Math.max(1, Math.round(item.durationSeconds))}s
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Share circle"
              accessibilityRole="button"
              onPress={() => {
                void shareCircle();
              }}
              style={({ pressed }) => [
                styles.railButton,
                pressed && styles.pressed,
              ]}
              testID="feed.share"
            >
              <Icon name="share" />
            </Pressable>
            <Pressable
              accessibilityLabel={
                canRequestNext ? 'Next circle' : 'No more queued circles'
              }
              accessibilityRole="button"
              accessibilityState={{ disabled: !canRequestNext }}
              disabled={!canRequestNext}
              onPress={requestNextCircle}
              style={({ pressed }) => [
                styles.railButton,
                !canRequestNext && styles.railButtonDisabled,
                pressed && styles.pressed,
              ]}
              testID="feed.next"
            >
              <Icon name="chevronDown" />
            </Pressable>
          </View>
        </View>

        {viewerStatusLabel ? (
          <GlassPill>
            <Text style={styles.ownerStatusText}>{viewerStatusLabel}</Text>
          </GlassPill>
        ) : null}
        {caption ? (
          <Text style={styles.caption}>{caption}</Text>
        ) : (
          <GlassPill>
            <Text style={styles.captionFallback}>
              {reactionStatus ?? 'Swipe right to like, left to pass'}
            </Text>
          </GlassPill>
        )}
        {reactionStatus || shareNotice ? (
          <View style={styles.statusRow}>
            {reactionStatus ? (
              <GlassPill>
                <Text style={styles.statusText} testID="feed.reaction-state">
                  {reactionStatus}
                </Text>
              </GlassPill>
            ) : null}
            {shareNotice ? (
              <GlassPill>
                <Text style={styles.statusText} testID="feed.share-state">
                  {shareNotice}
                </Text>
              </GlassPill>
            ) : null}
          </View>
        ) : null}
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

function PlayableVideo({
  onPlaybackError,
  shouldPlay,
  source,
}: {
  onPlaybackError: () => void;
  shouldPlay: boolean;
  source: string;
}) {
  const [feedSoundEnabled, setFeedSoundEnabledState] = useState(() =>
    isFeedSoundEnabled(),
  );
  const [soundOverlayEnabled, setSoundOverlayEnabled] = useState<
    boolean | null
  >(null);
  const soundOverlayFadeTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const soundOverlayOpacity = useRef(new Animated.Value(0)).current;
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
  const soundToggleAccessibilityLabel =
    getFeedSoundAccessibilityLabel(feedSoundEnabled);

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

  useEffect(() => {
    const updatePlayerSound = (enabled: boolean) => {
      setFeedSoundEnabledState(enabled);
      player.muted = !enabled;
    };

    updatePlayerSound(isFeedSoundEnabled());

    return subscribeFeedSound(updatePlayerSound);
  }, [player]);

  useEffect(() => {
    return () => {
      if (soundOverlayFadeTimeoutRef.current) {
        clearTimeout(soundOverlayFadeTimeoutRef.current);
      }

      soundOverlayOpacity.stopAnimation();
    };
  }, [soundOverlayOpacity]);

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
      <Pressable
        accessibilityLabel={soundToggleAccessibilityLabel}
        accessibilityRole="button"
        onPress={handleToggleFeedSound}
        style={styles.videoButton}
      >
        <VideoView
          player={player}
          style={styles.video}
          nativeControls={false}
          allowsVideoFrameAnalysis={false}
          contentFit="cover"
        />
        {soundOverlayEnabled !== null ? (
          <Animated.View
            accessible
            accessibilityLabel={getFeedSoundAccessibilityLabel(
              soundOverlayEnabled,
            )}
            pointerEvents="none"
            style={[
              styles.soundToggleOverlay,
              { opacity: soundOverlayOpacity },
            ]}
            testID="feed.sound-toggle-overlay"
          >
            <Icon
              color={colors.textPrimary}
              name={soundOverlayEnabled ? 'volume_2' : 'volume_x'}
              size={22}
            />
          </Animated.View>
        ) : null}
      </Pressable>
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
      <GlassPill>
        <Text style={styles.posterFallbackText}>Video ready</Text>
      </GlassPill>
    </View>
  );
}

function ExpoGoPlaybackNotice() {
  return (
    <View style={styles.posterFallback}>
      <GlassPill>
        <Text style={styles.posterFallbackText}>Preview only in Expo Go</Text>
      </GlassPill>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  backdropImage: {
    opacity: 0.58,
    transform: [{ scale: 1.12 }],
  },
  backdropFallback: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
  },
  backdropScrim: {
    flex: 1,
    backgroundColor: colors.backdropScrim,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.screenHorizontal,
    paddingTop: 24,
  },
  headerRow: {
    alignItems: 'center',
    elevation: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
    position: 'relative',
    zIndex: 24,
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flex: 1,
    gap: 12,
  },
  metaBlock: {
    flex: 1,
    gap: 2,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorder,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  avatarText: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  avatarImage: {
    height: '100%',
    width: '100%',
  },
  creator: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  time: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  moreWrap: {
    alignItems: 'flex-end',
    position: 'relative',
    zIndex: 20,
  },
  morePill: {
    alignItems: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorder,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  actionMenu: {
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.compactRadius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    padding: 6,
    position: 'absolute',
    right: 0,
    top: 44,
    width: 136,
    zIndex: 30,
  },
  actionMenuItem: {
    alignItems: 'center',
    borderRadius: shape.compactRadius,
    flexDirection: 'row',
    gap: 9,
    minHeight: 38,
    paddingHorizontal: 10,
  },
  actionMenuText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  mediaWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  video: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  videoButton: {
    flex: 1,
  },
  bufferingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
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
    backgroundColor: colors.surfaceOverlay,
    flex: 1,
    justifyContent: 'flex-end',
    padding: 20,
  },
  posterFallbackText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  actionRail: {
    gap: 18,
    position: 'absolute',
    bottom: 18,
  },
  railButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    justifyContent: 'center',
    minHeight: 38,
    minWidth: 42,
    padding: 0,
  },
  railButtonDisabled: {
    opacity: 0.34,
  },
  railLabel: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 3,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { height: 1, width: 0 },
    textShadowRadius: 3,
  },
  caption: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    maxWidth: 320,
    textAlign: 'center',
  },
  captionFallback: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  ownerStatusText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  statusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 28,
  },
  statusText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  reactionBadge: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    pointerEvents: 'none',
    position: 'absolute',
    top: '42%',
  },
  reactionBadgeMuted: {
    backgroundColor: colors.surface3,
  },
  reactionBadgeText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '700',
  },
  soundToggleOverlay: {
    alignItems: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorderStrong,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    height: 56,
    justifyContent: 'center',
    left: '50%',
    marginLeft: -28,
    marginTop: -28,
    position: 'absolute',
    top: '50%',
    width: 56,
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
