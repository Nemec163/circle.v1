type FeedSoundListener = (enabled: boolean) => void;

const feedSoundListeners = new Set<FeedSoundListener>();

let feedSoundEnabled = false;

export function isFeedSoundEnabled() {
  return feedSoundEnabled;
}

export function setFeedSoundEnabled(enabled: boolean) {
  if (feedSoundEnabled === enabled) {
    return;
  }

  feedSoundEnabled = enabled;

  for (const listener of Array.from(feedSoundListeners)) {
    listener(feedSoundEnabled);
  }
}

export function toggleFeedSound() {
  const enabled = !feedSoundEnabled;

  setFeedSoundEnabled(enabled);

  return enabled;
}

export function subscribeFeedSound(listener: FeedSoundListener) {
  feedSoundListeners.add(listener);

  return () => {
    feedSoundListeners.delete(listener);
  };
}
