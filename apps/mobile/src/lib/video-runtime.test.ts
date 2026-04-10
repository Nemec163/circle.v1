import { describe, expect, it } from 'vitest';

import { supportsNativeFeedPlayback } from './video-runtime';

describe('supportsNativeFeedPlayback', () => {
  it('disables expo-video playback inside Expo Go', () => {
    expect(
      supportsNativeFeedPlayback({
        appOwnership: 'expo',
        source: 'https://stream.mux.com/test.m3u8',
      }),
    ).toBe(false);
  });

  it('allows playback outside Expo Go when a source exists', () => {
    expect(
      supportsNativeFeedPlayback({
        appOwnership: null,
        source: 'https://stream.mux.com/test.m3u8',
      }),
    ).toBe(true);
  });
});
