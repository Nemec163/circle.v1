import { useCallback, useEffect, useMemo, useState } from 'react';

import { useVideoPlayer, VideoView } from 'expo-video';
import {
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';

import { colors, motion, shape } from '@circle/design-tokens';

import { Icon } from './mobile-chrome';

type DraftPreviewProps = {
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  uri: string;
};

type DraftPreviewPlayerProps = {
  compact: boolean;
  testID?: string;
  uri: string;
};

export function DraftPreview({
  compact = false,
  style,
  testID = 'draft-preview',
  uri,
}: DraftPreviewProps) {
  const { height, width } = useWindowDimensions();
  const frameSize = useMemo(() => {
    const maxHeight = compact
      ? 208
      : Math.min(320, Math.max(236, height * 0.38));
    const maxWidth = Math.max(120, width - (compact ? 120 : 88));
    const previewHeight = Math.min(maxHeight, maxWidth * (16 / 9));

    return {
      height: previewHeight,
      width: previewHeight * (9 / 16),
    };
  }, [compact, height, width]);

  return (
    <View
      style={[styles.frame, compact && styles.frameCompact, frameSize, style]}
      testID={testID}
    >
      <DraftPreviewPlayer
        key={uri}
        compact={compact}
        testID={testID}
        uri={uri}
      />
    </View>
  );
}

function DraftPreviewPlayer({ compact, testID, uri }: DraftPreviewPlayerProps) {
  const [muted, setMuted] = useState(true);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const player = useVideoPlayer(uri, (player) => {
    player.loop = true;
    player.muted = true;
    player.staysActiveInBackground = false;
    player.showNowPlayingNotification = false;
  });

  const markPlaybackFailed = useCallback(() => {
    setPlaybackFailed(true);
  }, []);

  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') {
        markPlaybackFailed();
      }
    });

    if (player.status === 'error') {
      markPlaybackFailed();
    }

    return () => {
      subscription.remove();
    };
  }, [markPlaybackFailed, player]);

  useEffect(() => {
    if (playbackFailed) {
      return;
    }

    const pause = () => {
      try {
        player.pause();
      } catch {
        // The player may already be released during a fast route change.
      }
    };

    try {
      const playAttempt = player.play() as unknown;

      if (
        playAttempt &&
        typeof (playAttempt as Promise<void>).catch === 'function'
      ) {
        (playAttempt as Promise<void>).catch(markPlaybackFailed);
      }
    } catch {
      markPlaybackFailed();
    }

    return pause;
  }, [markPlaybackFailed, playbackFailed, player]);

  if (playbackFailed) {
    return (
      <View style={styles.fallback}>
        <Icon color={colors.textSecondary} name="video" size={24} />
        <Text style={styles.fallbackTitle}>Preview unavailable</Text>
        <Text style={styles.fallbackBody}>
          The saved file could not be opened.
        </Text>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityHint="Toggles sound for this saved circle preview."
      accessibilityLabel={muted ? 'Unmute draft preview' : 'Mute draft preview'}
      accessibilityRole="button"
      onPress={() => setMuted((current) => !current)}
      style={({ pressed }) => [styles.previewButton, pressed && styles.pressed]}
      testID={`${testID}.toggle-sound`}
    >
      <VideoView
        allowsVideoFrameAnalysis={false}
        contentFit="cover"
        nativeControls={false}
        player={player}
        style={styles.video}
      />
      <View style={[styles.soundBadge, compact && styles.soundBadgeCompact]}>
        <Icon
          color={colors.textPrimary}
          name={muted ? 'volume_x' : 'volume_2'}
          size={compact ? 14 : 15}
        />
        <Text style={styles.soundText}>{muted ? 'Muted' : 'Sound'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { height: 18, width: 0 },
    shadowOpacity: 0.38,
    shadowRadius: 28,
  },
  frameCompact: {
    borderRadius: shape.compactRadius,
    shadowOffset: { height: 10, width: 0 },
    shadowOpacity: 0.26,
    shadowRadius: 18,
  },
  previewButton: {
    flex: 1,
  },
  video: {
    height: '100%',
    width: '100%',
  },
  fallback: {
    alignItems: 'center',
    backgroundColor: colors.surfaceOverlay,
    flex: 1,
    gap: 7,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  fallbackTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  fallbackBody: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  soundBadge: {
    alignItems: 'center',
    backgroundColor: colors.glassSheet,
    borderColor: colors.glassBorderStrong,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    bottom: 10,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    position: 'absolute',
    right: 10,
  },
  soundBadgeCompact: {
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    right: 8,
  },
  soundText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: motion.pressScale }],
  },
});
