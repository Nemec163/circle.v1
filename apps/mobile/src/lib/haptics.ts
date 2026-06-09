import * as ExpoHaptics from 'expo-haptics';
import { Platform } from 'react-native';

export type HapticImpactStyle = 'light' | 'medium' | 'heavy';
export type HapticNotificationType = 'success' | 'warning' | 'error';

type HapticsRuntime = {
  ImpactFeedbackStyle?: Partial<Record<'Light' | 'Medium' | 'Heavy', unknown>>;
  NotificationFeedbackType?: Partial<
    Record<'Success' | 'Warning' | 'Error', unknown>
  >;
  impactAsync?: unknown;
  notificationAsync?: unknown;
};

const IMPACT_STYLE_KEYS = {
  heavy: 'Heavy',
  light: 'Light',
  medium: 'Medium',
} as const;

const NOTIFICATION_TYPE_KEYS = {
  error: 'Error',
  success: 'Success',
  warning: 'Warning',
} as const;

function getRuntime(): HapticsRuntime {
  return ExpoHaptics as HapticsRuntime;
}

export function supportsHapticImpact(
  platformOs: string,
  runtime: HapticsRuntime,
) {
  return platformOs !== 'web' && typeof runtime.impactAsync === 'function';
}

export function supportsHapticNotification(
  platformOs: string,
  runtime: HapticsRuntime,
) {
  return (
    platformOs !== 'web' && typeof runtime.notificationAsync === 'function'
  );
}

export async function triggerImpact(style: HapticImpactStyle) {
  const runtime = getRuntime();

  if (!supportsHapticImpact(Platform.OS, runtime)) {
    return;
  }

  try {
    await (runtime.impactAsync as (impactStyle: unknown) => Promise<unknown>)(
      runtime.ImpactFeedbackStyle?.[IMPACT_STYLE_KEYS[style]] ?? style,
    );
  } catch (error) {
    warnHapticFailure(error);
  }
}

export async function triggerNotification(type: HapticNotificationType) {
  const runtime = getRuntime();

  if (!supportsHapticNotification(Platform.OS, runtime)) {
    return;
  }

  try {
    await (
      runtime.notificationAsync as (
        notificationType: unknown,
      ) => Promise<unknown>
    )(runtime.NotificationFeedbackType?.[NOTIFICATION_TYPE_KEYS[type]] ?? type);
  } catch (error) {
    warnHapticFailure(error);
  }
}

function warnHapticFailure(error: unknown) {
  console.warn('[haptics]', {
    error: error instanceof Error ? error.message : error,
  });
}
