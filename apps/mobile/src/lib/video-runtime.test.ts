import { describe, expect, it } from 'vitest';

import {
  shouldShowFeedVideoBuffering,
  supportsNativeFeedPlayback,
} from './video-runtime';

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

describe('shouldShowFeedVideoBuffering', () => {
  it('shows while the current visible player is idle or loading', () => {
    expect(
      shouldShowFeedVideoBuffering({
        shouldPlay: true,
        status: 'idle',
      }),
    ).toBe(true);
    expect(
      shouldShowFeedVideoBuffering({
        shouldPlay: true,
        status: 'loading',
      }),
    ).toBe(true);
  });

  it('hides once ready, errored, or not the active player', () => {
    expect(
      shouldShowFeedVideoBuffering({
        shouldPlay: true,
        status: 'readyToPlay',
      }),
    ).toBe(false);
    expect(
      shouldShowFeedVideoBuffering({
        shouldPlay: true,
        status: 'error',
      }),
    ).toBe(false);
    expect(
      shouldShowFeedVideoBuffering({
        shouldPlay: false,
        status: 'loading',
      }),
    ).toBe(false);
  });
});
