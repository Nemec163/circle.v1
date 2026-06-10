import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { isLiquidGlassAvailable } from 'expo-glass-effect';

type PlatformOS = typeof Platform.OS;

export type GlassAvailabilityInput = {
  liquidGlassAvailable: boolean;
  platformOS: PlatformOS;
  reduceTransparencyEnabled: boolean;
};

export function shouldUseLiquidGlass({
  liquidGlassAvailable,
  platformOS,
  reduceTransparencyEnabled,
}: GlassAvailabilityInput) {
  return (
    platformOS === 'ios' && liquidGlassAvailable && !reduceTransparencyEnabled
  );
}

export function getNativeLiquidGlassAvailable() {
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

export async function readReduceTransparencyEnabled() {
  try {
    return await AccessibilityInfo.isReduceTransparencyEnabled();
  } catch {
    return true;
  }
}

export function useLiquidGlassAvailable() {
  const [reduceTransparencyEnabled, setReduceTransparencyEnabled] =
    useState(true);
  const [liquidGlassAvailable] = useState(getNativeLiquidGlassAvailable);

  useEffect(() => {
    let mounted = true;

    readReduceTransparencyEnabled().then((enabled) => {
      if (mounted) {
        setReduceTransparencyEnabled(enabled);
      }
    });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      setReduceTransparencyEnabled,
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return shouldUseLiquidGlass({
    liquidGlassAvailable,
    platformOS: Platform.OS,
    reduceTransparencyEnabled,
  });
}
