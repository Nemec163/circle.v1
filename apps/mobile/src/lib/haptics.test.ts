import { beforeEach, describe, expect, it, vi } from 'vitest';

const { haptics, platform } = vi.hoisted(() => ({
  haptics: {
    ImpactFeedbackStyle: {
      Heavy: 'heavy-native',
      Light: 'light-native',
      Medium: 'medium-native',
    },
    NotificationFeedbackType: {
      Error: 'error-native',
      Success: 'success-native',
      Warning: 'warning-native',
    },
    impactAsync: vi.fn(async () => undefined),
    notificationAsync: vi.fn(async () => undefined),
  },
  platform: {
    OS: 'ios',
  },
}));

vi.mock('expo-haptics', () => haptics);

vi.mock('react-native', () => ({
  Platform: platform,
}));

import {
  supportsHapticImpact,
  supportsHapticNotification,
  triggerImpact,
  triggerNotification,
} from './haptics';

describe('haptics runtime wrapper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'ios';
    haptics.impactAsync = vi.fn(async () => undefined);
    haptics.notificationAsync = vi.fn(async () => undefined);
  });

  it('no-ops on web', async () => {
    platform.OS = 'web';

    await triggerImpact('light');
    await triggerNotification('success');

    expect(haptics.impactAsync).not.toHaveBeenCalled();
    expect(haptics.notificationAsync).not.toHaveBeenCalled();
    expect(supportsHapticImpact('web', haptics)).toBe(false);
    expect(supportsHapticNotification('web', haptics)).toBe(false);
  });

  it('no-ops when native haptics functions are unavailable', async () => {
    haptics.impactAsync = undefined as unknown as typeof haptics.impactAsync;
    haptics.notificationAsync =
      undefined as unknown as typeof haptics.notificationAsync;

    await triggerImpact('medium');
    await triggerNotification('warning');

    expect(supportsHapticImpact('ios', haptics)).toBe(false);
    expect(supportsHapticNotification('ios', haptics)).toBe(false);
  });

  it('forwards impact and notification calls when native haptics are available', async () => {
    await triggerImpact('heavy');
    await triggerNotification('error');

    expect(haptics.impactAsync).toHaveBeenCalledWith('heavy-native');
    expect(haptics.notificationAsync).toHaveBeenCalledWith('error-native');
    expect(supportsHapticImpact('ios', haptics)).toBe(true);
    expect(supportsHapticNotification('android', haptics)).toBe(true);
  });

  it('warns without throwing when native haptics reject', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    haptics.impactAsync.mockRejectedValueOnce(new Error('not available'));

    await expect(triggerImpact('light')).resolves.toBeUndefined();

    expect(warnSpy).toHaveBeenCalledWith('[haptics]', {
      error: 'not available',
    });

    warnSpy.mockRestore();
  });
});
