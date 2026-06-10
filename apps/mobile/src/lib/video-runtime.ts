export function supportsNativeFeedPlayback(params: {
  appOwnership: string | null;
  source: string | null;
}) {
  return params.appOwnership !== 'expo' && Boolean(params.source);
}

export type FeedVideoPlayerStatus =
  | 'idle'
  | 'loading'
  | 'readyToPlay'
  | 'error';

export function shouldShowFeedVideoBuffering(params: {
  shouldPlay: boolean;
  status: FeedVideoPlayerStatus;
}) {
  return params.shouldPlay && ['idle', 'loading'].includes(params.status);
}
