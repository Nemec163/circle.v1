import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';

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
  return (
    <View
      accessible={false}
      style={[
        styles.block,
        {
          borderRadius,
          height,
          width,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.glassChip,
    overflow: 'hidden',
  },
});
