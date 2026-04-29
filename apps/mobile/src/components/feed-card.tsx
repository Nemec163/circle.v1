import { useEffect, useMemo, useState } from 'react';

import Constants from 'expo-constants';
import {
  Image,
  ImageBackground,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import type { FeedItem } from '@circle/contracts';
import { colors, motion, shape, spacing } from '@circle/design-tokens';

import { supportsNativeFeedPlayback } from '../lib/video-runtime';
import { CircleMediaFrame, GlassPill, Icon } from './mobile-chrome';

type FeedCardProps = {
  item: FeedItem;
  shouldPlay: boolean;
  shouldMountPlayer: boolean;
  useFallbackPlayback: boolean;
};

export function FeedCard({
  item,
  shouldPlay,
  shouldMountPlayer,
  useFallbackPlayback,
}: FeedCardProps) {
  const [liked, setLiked] = useState(false);
  const { height, width } = useWindowDimensions();
  const source = useFallbackPlayback
    ? (item.fallbackPlaybackUrl ?? item.playbackUrl)
    : item.playbackUrl;
  const canUseNativePlayback = supportsNativeFeedPlayback({
    appOwnership: Constants.appOwnership,
    source,
  });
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
  const localLikes = liked ? 1 : 0;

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

      <View style={styles.content}>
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
          <View style={styles.morePill}>
            <Icon name="more" />
          </View>
        </View>

        <View style={styles.mediaWrap}>
          <CircleMediaFrame size={frameSize}>
            {item.posterUrl ? (
              <ImageBackground
                source={{ uri: item.posterUrl }}
                style={styles.video}
                imageStyle={{
                  borderRadius: frameSize / 2,
                }}
              >
                {canUseNativePlayback && shouldMountPlayer ? (
                  <PlayableVideo shouldPlay={shouldPlay} source={source} />
                ) : !canUseNativePlayback ? (
                  <ExpoGoPlaybackNotice />
                ) : (
                  <PlaybackPlaceholder />
                )}
              </ImageBackground>
            ) : canUseNativePlayback && shouldMountPlayer ? (
              <PlayableVideo shouldPlay={shouldPlay} source={source} />
            ) : !canUseNativePlayback ? (
              <ExpoGoPlaybackNotice />
            ) : (
              <PlaybackPlaceholder />
            )}
          </CircleMediaFrame>

          <View style={[styles.actionRail, { right: railRight }]}>
            <Pressable
              accessibilityLabel={liked ? 'Unlike circle' : 'Like circle'}
              accessibilityRole="button"
              onPress={() => setLiked((current) => !current)}
              style={({ pressed }) => [
                styles.railButton,
                liked && styles.railButtonActive,
                pressed && styles.pressed,
              ]}
              testID="feed.like"
            >
              <Icon
                color={liked ? colors.recording : colors.textPrimary}
                filled={liked}
                name="heart"
              />
              <Text style={styles.railLabel}>{localLikes}</Text>
            </Pressable>
            <View style={styles.railButton}>
              <Icon name="watch" />
              <Text style={styles.railLabel}>
                {Math.max(1, Math.round(item.durationSeconds))}s
              </Text>
            </View>
            <View style={styles.railButton}>
              <Icon name="share" />
            </View>
          </View>
        </View>

        {caption ? (
          <Text style={styles.caption}>{caption}</Text>
        ) : (
          <GlassPill>
            <Text style={styles.captionFallback}>
              Swipe for the next circle
            </Text>
          </GlassPill>
        )}
      </View>
    </View>
  );
}

function PlayableVideo({
  shouldPlay,
  source,
}: {
  shouldPlay: boolean;
  source: string | null;
}) {
  const player = useVideoPlayer(source);

  useEffect(() => {
    player.loop = true;
    player.muted = false;
  }, [player]);

  useEffect(() => {
    if (shouldPlay) {
      player.play();
      return () => {
        player.pause();
      };
    }

    player.pause();
  }, [player, shouldPlay]);

  return (
    <VideoView
      player={player}
      style={styles.video}
      nativeControls={false}
      allowsVideoFrameAnalysis={false}
      contentFit="cover"
    />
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
    paddingBottom: shape.tabBarHeight + 48,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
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
  railButtonActive: {
    backgroundColor: 'transparent',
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
