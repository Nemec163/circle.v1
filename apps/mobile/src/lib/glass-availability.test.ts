import { beforeEach, describe, expect, it, vi } from 'vitest';

const { accessibilityInfo, glassEffect, platform } = vi.hoisted(() => ({
  accessibilityInfo: {
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
    isReduceTransparencyEnabled: vi.fn(async () => false),
  },
  glassEffect: {
    isLiquidGlassAvailable: vi.fn(() => true),
  },
  platform: {
    OS: 'ios',
  },
}));

vi.mock('expo-glass-effect', () => glassEffect);

vi.mock('react-native', () => ({
  AccessibilityInfo: accessibilityInfo,
  Platform: platform,
}));

import {
  getNativeLiquidGlassAvailable,
  readReduceTransparencyEnabled,
  shouldUseLiquidGlass,
} from './glass-availability';

describe('glass availability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = 'ios';
    glassEffect.isLiquidGlassAvailable.mockReset();
    glassEffect.isLiquidGlassAvailable.mockReturnValue(true);
    accessibilityInfo.isReduceTransparencyEnabled.mockReset();
    accessibilityInfo.isReduceTransparencyEnabled.mockResolvedValue(false);
  });

  it('uses native Liquid Glass only on iOS when Reduce Transparency is off', () => {
    expect(
      shouldUseLiquidGlass({
        liquidGlassAvailable: true,
        platformOS: 'ios',
        reduceTransparencyEnabled: false,
      }),
    ).toBe(true);
  });

  it('falls back when Reduce Transparency is enabled', () => {
    expect(
      shouldUseLiquidGlass({
        liquidGlassAvailable: true,
        platformOS: 'ios',
        reduceTransparencyEnabled: true,
      }),
    ).toBe(false);
  });

  it('falls back outside iOS or when the native API is unavailable', () => {
    expect(
      shouldUseLiquidGlass({
        liquidGlassAvailable: true,
        platformOS: 'android',
        reduceTransparencyEnabled: false,
      }),
    ).toBe(false);
    expect(
      shouldUseLiquidGlass({
        liquidGlassAvailable: false,
        platformOS: 'ios',
        reduceTransparencyEnabled: false,
      }),
    ).toBe(false);
  });

  it('reads native Liquid Glass availability through expo-glass-effect', () => {
    expect(getNativeLiquidGlassAvailable()).toBe(true);
    expect(glassEffect.isLiquidGlassAvailable).toHaveBeenCalled();
  });

  it('falls back when the native Liquid Glass probe throws', () => {
    glassEffect.isLiquidGlassAvailable.mockImplementation(() => {
      throw new Error('unavailable');
    });

    expect(getNativeLiquidGlassAvailable()).toBe(false);
  });

  it('reads Reduce Transparency through AccessibilityInfo', async () => {
    accessibilityInfo.isReduceTransparencyEnabled.mockResolvedValue(true);

    await expect(readReduceTransparencyEnabled()).resolves.toBe(true);
    expect(accessibilityInfo.isReduceTransparencyEnabled).toHaveBeenCalled();
  });

  it('treats Reduce Transparency read failures as fallback-required', async () => {
    accessibilityInfo.isReduceTransparencyEnabled.mockImplementation(
      async () => {
        throw new Error('settings unavailable');
      },
    );

    await expect(readReduceTransparencyEnabled()).resolves.toBe(true);
  });
});
