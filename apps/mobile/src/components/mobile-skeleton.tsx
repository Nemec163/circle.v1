import { useEffect, useRef, useState } from 'react';

import type { StyleProp, ViewStyle } from 'react-native';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
} from 'react-native';

import { colors, shape } from '@circle/design-tokens';

type SkeletonBlockProps = {
  borderRadius?: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  width?: ViewStyle['width'];
};

export function SkeletonBlock({
  borderRadius = shape.compactRadius,
  height,
  style,
  width = '100%',
}: SkeletonBlockProps) {
  const reduceMotionEnabled = useReduceMotionEnabled();
  const shimmerProgress = useRef(new Animated.Value(0)).current;
  const [measuredWidth, setMeasuredWidth] = useState(0);

  useEffect(() => {
    if (reduceMotionEnabled || measuredWidth <= 0) {
      return;
    }

    shimmerProgress.setValue(0);
    const animation = Animated.loop(
      Animated.timing(shimmerProgress, {
        duration: 1400,
        easing: Easing.inOut(Easing.ease),
        toValue: 1,
        useNativeDriver: true,
      }),
    );

    animation.start();

    return () => {
      animation.stop();
    };
  }, [measuredWidth, reduceMotionEnabled, shimmerProgress]);

  const translateX = shimmerProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-SHIMMER_WIDTH, measuredWidth + SHIMMER_WIDTH],
  });

  return (
    <View
      accessible={false}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        setMeasuredWidth((currentWidth) =>
          currentWidth === nextWidth ? currentWidth : nextWidth,
        );
      }}
      style={[
        styles.block,
        {
          borderRadius,
          height,
          width,
        },
        style,
      ]}
    >
      {!reduceMotionEnabled && measuredWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.shimmer,
            {
              transform: [{ translateX }],
              width: SHIMMER_WIDTH,
            },
          ]}
        >
          <View style={styles.shimmerEdge} />
          <View style={styles.shimmerCenter} />
          <View style={styles.shimmerEdge} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const SHIMMER_WIDTH = 112;

function useReduceMotionEnabled() {
  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(true);

  useEffect(() => {
    let mounted = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) {
          setReduceMotionEnabled(enabled);
        }
      })
      .catch(() => {
        if (mounted) {
          setReduceMotionEnabled(true);
        }
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotionEnabled,
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reduceMotionEnabled;
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.glassChip,
    overflow: 'hidden',
  },
  shimmer: {
    bottom: 0,
    flexDirection: 'row',
    position: 'absolute',
    top: 0,
  },
  shimmerEdge: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    flex: 1,
  },
  shimmerCenter: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    flex: 1.2,
  },
});
