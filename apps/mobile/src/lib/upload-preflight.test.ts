import { describe, expect, it } from 'vitest';

import { buildUploadPreflightFrameTimes } from './upload-preflight-frames';

describe('upload preflight frame selection', () => {
  it('keeps explicit early, middle, and late anchors', () => {
    const frameTimes = buildUploadPreflightFrameTimes(15, 6);

    expect(frameTimes).toHaveLength(6);
    expect(frameTimes[0]).toBeCloseTo(0.25, 3);
    expect(frameTimes).toContain(7.5);
    expect(frameTimes[frameTimes.length - 1]).toBeCloseTo(14.75, 3);
  });
});
