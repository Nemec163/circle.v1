import { describe, expect, it } from 'vitest';

import { colors, motion, shape, typography } from './index.js';

describe('design tokens', () => {
  it('exposes the R9.A color and typography foundations', () => {
    expect(colors.backgroundMedia).toBe('#000000');
    expect(colors.textTertiary).toBe('rgba(255, 255, 255, 0.48)');
    expect(colors.textQuaternary).toBe('rgba(255, 255, 255, 0.28)');
    expect(colors.scrimSoft).toBe('rgba(0, 0, 0, 0.4)');
    expect(colors.scrimStrong).toBe('rgba(0, 0, 0, 0.74)');
    expect(typography.largeTitle).toEqual({
      fontSize: 34,
      lineHeight: 41,
      fontWeight: '700',
    });
    expect(typography.caption2).toEqual({
      fontSize: 11,
      lineHeight: 13,
      fontWeight: '400',
    });
  });

  it('creates capsule radii from the control height', () => {
    expect(shape.capsule(44)).toBe(22);
    expect(shape.capsule(52)).toBe(26);
  });

  it('creates concentric inner radii without going negative', () => {
    expect(shape.concentric(28, 8)).toBe(20);
    expect(shape.concentric(6, 12)).toBe(0);
  });

  it('keeps RN Animated.spring presets in one config shape', () => {
    expect(motion.spring.smooth).toEqual({
      damping: 30,
      stiffness: 220,
      mass: 1,
    });
    expect(motion.spring.snappy).toHaveProperty('damping');
    expect(motion.spring.bouncy).toHaveProperty('stiffness');
  });
});
