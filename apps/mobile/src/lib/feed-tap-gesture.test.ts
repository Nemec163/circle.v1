import { describe, expect, it } from 'vitest';

import {
  FEED_DOUBLE_TAP_WINDOW_MS,
  resolveFeedTapGesture,
} from './feed-tap-gesture';

describe('feed tap gesture discrimination', () => {
  it('starts a pending single tap when there is no previous tap', () => {
    expect(resolveFeedTapGesture(null, 1000)).toEqual({
      kind: 'pending-single-tap',
      tapAtMs: 1000,
    });
  });

  it('resolves to a double tap inside the configured window', () => {
    expect(resolveFeedTapGesture(1000, 1240)).toEqual({
      kind: 'double-tap',
    });
  });

  it('treats the double tap window boundary as a double tap', () => {
    expect(
      resolveFeedTapGesture(1000, 1000 + FEED_DOUBLE_TAP_WINDOW_MS),
    ).toEqual({
      kind: 'double-tap',
    });
  });

  it('starts a new pending single tap after the window expires', () => {
    expect(
      resolveFeedTapGesture(1000, 1000 + FEED_DOUBLE_TAP_WINDOW_MS + 1),
    ).toEqual({
      kind: 'pending-single-tap',
      tapAtMs: 1251,
    });
  });

  it('ignores out-of-order timestamps as a new single tap', () => {
    expect(resolveFeedTapGesture(1000, 900)).toEqual({
      kind: 'pending-single-tap',
      tapAtMs: 900,
    });
  });
});
