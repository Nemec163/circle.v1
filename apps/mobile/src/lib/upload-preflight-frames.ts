const MIN_FRAME_TIME_SECONDS = 0.25;

export function buildUploadPreflightFrameTimes(
  durationSeconds: number,
  frameCount: number,
) {
  const points = new Set<number>(
    [
      MIN_FRAME_TIME_SECONDS,
      durationSeconds / 2,
      Math.max(
        durationSeconds - MIN_FRAME_TIME_SECONDS,
        MIN_FRAME_TIME_SECONDS,
      ),
    ].map((value) => clampFrameTime(value, durationSeconds)),
  );

  for (let index = 0; index < frameCount; index += 1) {
    if (points.size >= frameCount) {
      break;
    }

    const fraction = (index + 0.5) / frameCount;
    points.add(clampFrameTime(durationSeconds * fraction, durationSeconds));
  }

  return [...points].sort((left, right) => left - right).slice(0, frameCount);
}

function clampFrameTime(value: number, durationSeconds: number) {
  return Math.max(
    MIN_FRAME_TIME_SECONDS,
    Math.min(
      value,
      Math.max(
        durationSeconds - MIN_FRAME_TIME_SECONDS,
        MIN_FRAME_TIME_SECONDS,
      ),
    ),
  );
}
