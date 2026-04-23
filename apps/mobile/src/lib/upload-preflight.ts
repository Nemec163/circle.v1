import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer } from 'expo-video';

import type { UploadIntentCreateRequest } from '@circle/contracts';
import { buildUploadPreflightFrameTimes } from './upload-preflight-frames';

const PREFLIGHT_FRAME_COUNT = 6;
const PREFLIGHT_IMAGE_SIZE = 360;

export async function buildUploadIntentRequestWithPreflight(
  videoUri: string,
): Promise<UploadIntentCreateRequest> {
  const player = createVideoPlayer(null);

  try {
    await player.replaceAsync({ uri: videoUri });
    const durationSeconds = normalizeDuration(player.duration);
    const frameTimes = buildUploadPreflightFrameTimes(
      durationSeconds,
      PREFLIGHT_FRAME_COUNT,
    );
    const thumbnails = await player.generateThumbnailsAsync(frameTimes, {
      maxHeight: PREFLIGHT_IMAGE_SIZE,
      maxWidth: PREFLIGHT_IMAGE_SIZE,
    });
    const frames = await Promise.all(
      thumbnails.map(async (thumbnail, index) => {
        const rendered =
          await ImageManipulator.manipulate(thumbnail).renderAsync();
        const savedImage = await rendered.saveAsync({
          base64: true,
          compress: 0.7,
          format: SaveFormat.JPEG,
        });

        if (!savedImage.base64) {
          throw new Error(
            'Circle could not prepare preview frames for upload moderation.',
          );
        }

        return {
          imageBase64: savedImage.base64,
          mimeType: 'image/jpeg' as const,
          requestedTimeSeconds:
            frameTimes[index] ?? thumbnail.requestedTime ?? 0,
        };
      }),
    );

    return {
      preflight: {
        durationSeconds,
        frames,
      },
    };
  } finally {
    const releasablePlayer = player as { release?: () => void };
    releasablePlayer.release?.();
  }
}

function normalizeDuration(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return 15;
  }

  return Math.max(value, 1);
}
