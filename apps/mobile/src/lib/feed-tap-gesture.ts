export const FEED_DOUBLE_TAP_WINDOW_MS = 250;

type PendingSingleTapDecision = {
  kind: 'pending-single-tap';
  tapAtMs: number;
};

type DoubleTapDecision = {
  kind: 'double-tap';
};

export type FeedTapGestureDecision =
  | PendingSingleTapDecision
  | DoubleTapDecision;

export function resolveFeedTapGesture(
  previousTapAtMs: number | null,
  currentTapAtMs: number,
  windowMs = FEED_DOUBLE_TAP_WINDOW_MS,
): FeedTapGestureDecision {
  if (
    previousTapAtMs !== null &&
    currentTapAtMs >= previousTapAtMs &&
    currentTapAtMs - previousTapAtMs <= windowMs
  ) {
    return { kind: 'double-tap' };
  }

  return {
    kind: 'pending-single-tap',
    tapAtMs: currentTapAtMs,
  };
}
