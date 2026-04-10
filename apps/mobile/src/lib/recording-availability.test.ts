import { describe, expect, it } from 'vitest';

import {
  getCameraUnavailableMessage,
  shouldProbeCameraAvailability,
} from './recording-availability';

describe('getCameraUnavailableMessage', () => {
  it('explains the simulator limitation on iOS', () => {
    expect(getCameraUnavailableMessage('ios')).toContain('iOS Simulator');
  });

  it('returns a generic message for unknown runtimes', () => {
    expect(getCameraUnavailableMessage('web')).toBe(
      'Camera recording is unavailable in this runtime.',
    );
  });

  it('does not probe availability on a real native device', () => {
    expect(shouldProbeCameraAvailability('ios', true)).toBe(false);
    expect(shouldProbeCameraAvailability('android', true)).toBe(false);
    expect(shouldProbeCameraAvailability('web', false)).toBe(true);
    expect(shouldProbeCameraAvailability('ios', false)).toBe(true);
  });
});
