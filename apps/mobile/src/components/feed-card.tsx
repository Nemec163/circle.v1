import { useEffect, useRef } from 'react';

import Constants from 'expo-constants';
import { ImageBackground, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

import type { FeedItem } from '@circle/contracts';
import { colors, shape } from '@circle/design-tokens';

import { supportsNativeFeedPlayback } from '../lib/video-runtime';

type FeedCardProps = {
  item: FeedItem;
  shouldPlay: boolean;
  useFallbackPlayback: boolean;
};

export function FeedCard({
  item,
  shouldPlay,
  useFallbackPlayback,
}: FeedCardProps) {
  const source = useFallbackPlayback
    ? (item.fallbackPlaybackUrl ?? item.playbackUrl)
    : item.playbackUrl;
  const canUseNativePlayback = supportsNativeFeedPlayback({
    appOwnership: Constants.appOwnership,
    source,
  });

  return (
    <View style={styles.card}>
      <Text style={styles.wordmark}>circle</Text>
      <View style={styles.frame}>
        {item.posterUrl ? (
          <ImageBackground
            source={{ uri: item.posterUrl }}
            style={styles.video}
            imageStyle={styles.videoMask}
          >
            {canUseNativePlayback ? (
              <PlayableVideo
                itemId={item.id}
                shouldPlay={shouldPlay}
                source={source}
              />
            ) : (
              <ExpoGoPlaybackNotice />
            )}
          </ImageBackground>
        ) : (
          <>
            {canUseNativePlayback ? (
              <PlayableVideo
                itemId={item.id}
                shouldPlay={shouldPlay}
                source={source}
              />
            ) : (
              <ExpoGoPlaybackNotice />
            )}
          </>
        )}
      </View>
      <View style={styles.metaRow}>
        <View style={styles.metaBlock}>
          <Text style={styles.creator}>
            {item.creator.displayName ?? 'circle creator'}
          </Text>
          <Text style={styles.caption}>{item.caption ?? 'Swipe for next'}</Text>
        </View>
        <View style={styles.statusPill}>
          <Text style={styles.statusText}>
            {shouldPlay ? 'Playing' : 'Ready next'}
          </Text>
        </View>
      </View>
    </View>
  );
}

function PlayableVideo({
  itemId,
  shouldPlay,
  source,
}: {
  itemId: string;
  shouldPlay: boolean;
  source: string | null;
}) {
  const playStartRef = useRef<number | null>(null);
  const hasRenderedFirstFrame = useRef(false);
  const player = useVideoPlayer(source);

  useEffect(() => {
    player.loop = true;
    player.muted = false;

    if (shouldPlay) {
      player.play();
    }
  }, [player, shouldPlay]);

  useEffect(() => {
    const statusSubscription = player.addListener?.('statusChange', (event) => {
      if (!hasRenderedFirstFrame.current) {
        return;
      }

      if (event.status === 'loading') {
        playStartRef.current = Date.now();
        return;
      }

      if (event.status === 'readyToPlay' && playStartRef.current) {
        console.info('[feed-performance]', {
          metric: 'rebufferMs',
          videoId: itemId,
          value: Date.now() - playStartRef.current,
        });
        playStartRef.current = null;
      }
    });

    return () => {
      statusSubscription?.remove();
    };
  }, [itemId, player]);

  useEffect(() => {
    if (shouldPlay) {
      playStartRef.current = Date.now();
      player.play();
      return;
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
      onFirstFrameRender={() => {
        if (!playStartRef.current) {
          return;
        }

        hasRenderedFirstFrame.current = true;
        console.info('[feed-performance]', {
          metric: 'ttffMs',
          videoId: itemId,
          value: Date.now() - playStartRef.current,
          source,
        });
      }}
    />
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
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 132,
    gap: 20,
    backgroundColor: colors.background,
  },
  wordmark: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    textTransform: 'lowercase',
  },
  frame: {
    alignSelf: 'center',
    width: 320,
    height: 320,
    borderRadius: 160,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  video: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  videoMask: {
    borderRadius: 160,
  },
  posterFallback: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
  },
  posterFallbackText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    alignItems: 'center',
  },
  metaBlock: {
    flex: 1,
    gap: 8,
  },
  creator: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  caption: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  statusPill: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  statusText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
});
