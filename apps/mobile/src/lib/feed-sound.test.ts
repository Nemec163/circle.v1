import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  isFeedSoundEnabled,
  setFeedSoundEnabled,
  subscribeFeedSound,
  toggleFeedSound,
} from './feed-sound';

describe('feed sound store', () => {
  beforeEach(() => {
    setFeedSoundEnabled(false);
  });

  it('starts muted for each app session', () => {
    expect(isFeedSoundEnabled()).toBe(false);
  });

  it('toggles sound and returns the new value', () => {
    expect(toggleFeedSound()).toBe(true);
    expect(isFeedSoundEnabled()).toBe(true);

    expect(toggleFeedSound()).toBe(false);
    expect(isFeedSoundEnabled()).toBe(false);
  });

  it('notifies subscribers only while they are subscribed', () => {
    const listener = vi.fn<(enabled: boolean) => void>();
    const unsubscribe = subscribeFeedSound(listener);

    expect(listener).not.toHaveBeenCalled();

    setFeedSoundEnabled(true);
    setFeedSoundEnabled(true);
    toggleFeedSound();

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenNthCalledWith(1, true);
    expect(listener).toHaveBeenNthCalledWith(2, false);

    unsubscribe();
    toggleFeedSound();

    expect(listener).toHaveBeenCalledTimes(2);
  });
});
