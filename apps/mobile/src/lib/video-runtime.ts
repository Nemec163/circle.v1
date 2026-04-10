export function supportsNativeFeedPlayback(params: {
  appOwnership: string | null;
  source: string | null;
}) {
  return params.appOwnership !== 'expo' && Boolean(params.source);
}
