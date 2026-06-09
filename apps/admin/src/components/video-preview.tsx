'use client';

import type Hls from 'hls.js';
import type { MutableRefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

type VideoPreviewProps = {
  fallbackUrl?: string | null;
  playbackUrl: string | null;
  posterUrl?: string | null;
};

type VideoSourceState = {
  forceHls: boolean;
  url: string;
} | null;

type PreviewVideoElement = HTMLVideoElement & {
  canPlayType: (type: string) => string;
  load: () => void;
  removeAttribute: (qualifiedName: string) => void;
  src: string;
};

export function VideoPreview({
  fallbackUrl = null,
  playbackUrl,
  posterUrl = null,
}: VideoPreviewProps) {
  const videoRef = useRef<PreviewVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const fallbackUrlRef = useRef<string | null>(fallbackUrl);
  const fallbackUsedRef = useRef(false);
  const hlsRetryUsedRef = useRef(false);
  const sourceStateRef = useRef<VideoSourceState>(
    getInitialSource(playbackUrl, fallbackUrl),
  );
  const [sourceState, setSourceState] = useState<VideoSourceState>(
    sourceStateRef.current,
  );

  useEffect(() => {
    const nextSource = getInitialSource(playbackUrl, fallbackUrl);

    fallbackUrlRef.current = fallbackUrl;
    fallbackUsedRef.current = false;
    hlsRetryUsedRef.current = false;
    sourceStateRef.current = nextSource;
    setSourceState(nextSource);
  }, [fallbackUrl, playbackUrl]);

  useEffect(() => {
    sourceStateRef.current = sourceState;
  }, [sourceState]);

  const handlePlaybackError = useCallback(() => {
    const currentSource = sourceStateRef.current;
    const fallback = fallbackUrlRef.current;

    if (
      fallback &&
      !fallbackUsedRef.current &&
      currentSource?.url !== fallback
    ) {
      fallbackUsedRef.current = true;
      hlsRetryUsedRef.current = false;
      setSourceState({ forceHls: false, url: fallback });
      return;
    }

    const video = videoRef.current;

    if (
      !currentSource ||
      currentSource.forceHls ||
      hlsRetryUsedRef.current ||
      isLikelyHlsSource(currentSource.url) ||
      canPlayNativeHls(video)
    ) {
      return;
    }

    hlsRetryUsedRef.current = true;
    setSourceState({ forceHls: true, url: currentSource.url });
  }, []);

  useEffect(() => {
    const video = videoRef.current;

    if (!video || !sourceState) {
      return undefined;
    }

    let cancelled = false;
    let activeHls: Hls | null = null;
    const selectedSource = sourceState;
    const videoElement = video;

    async function attachSource() {
      destroyHls(hlsRef);
      videoElement.removeAttribute('src');
      videoElement.load();

      const shouldUseHls =
        (selectedSource.forceHls || isLikelyHlsSource(selectedSource.url)) &&
        !canPlayNativeHls(videoElement);

      if (shouldUseHls) {
        const { default: Hls } = await import('hls.js');

        if (cancelled) {
          return;
        }

        if (Hls.isSupported()) {
          activeHls = new Hls();
          hlsRef.current = activeHls;
          activeHls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) {
              handlePlaybackError();
            }
          });
          activeHls.loadSource(selectedSource.url);
          activeHls.attachMedia(videoElement);
          return;
        }
      }

      if (!cancelled) {
        videoElement.src = selectedSource.url;
      }
    }

    void attachSource();

    return () => {
      cancelled = true;

      if (activeHls) {
        activeHls.destroy();
      }

      if (hlsRef.current === activeHls) {
        hlsRef.current = null;
      }

      videoElement.removeAttribute('src');
      videoElement.load();
    };
  }, [handlePlaybackError, sourceState]);

  useEffect(() => {
    return () => {
      destroyHls(hlsRef);
    };
  }, []);

  if (!sourceState) {
    return (
      <div className="videoPreview__frame">
        {posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt="Upload poster"
            className="videoPreview__poster"
            src={posterUrl}
          />
        ) : (
          <div className="videoPreview__placeholder">No playback available</div>
        )}
      </div>
    );
  }

  return (
    <div className="videoPreview__frame">
      <video
        className="videoPreview__media"
        controls
        muted
        onError={handlePlaybackError}
        playsInline
        poster={posterUrl ?? undefined}
        preload="none"
        ref={(element) => {
          videoRef.current = element as PreviewVideoElement | null;
        }}
      />
    </div>
  );
}

function getInitialSource(
  playbackUrl: string | null,
  fallbackUrl?: string | null,
): VideoSourceState {
  const url = playbackUrl ?? fallbackUrl ?? null;

  return url ? { forceHls: false, url } : null;
}

function isLikelyHlsSource(url: string) {
  const lowerUrl = url.toLowerCase();

  if (
    lowerUrl.includes('.m3u8') ||
    lowerUrl.includes('application/vnd.apple.mpegurl') ||
    lowerUrl.includes('application/x-mpegurl')
  ) {
    return true;
  }

  try {
    return new URL(url).pathname.toLowerCase().endsWith('.m3u8');
  } catch {
    return false;
  }
}

function canPlayNativeHls(video: PreviewVideoElement | null) {
  return Boolean(video?.canPlayType('application/vnd.apple.mpegurl'));
}

function destroyHls(hlsRef: MutableRefObject<Hls | null>) {
  if (!hlsRef.current) {
    return;
  }

  hlsRef.current.destroy();
  hlsRef.current = null;
}

export default VideoPreview;
