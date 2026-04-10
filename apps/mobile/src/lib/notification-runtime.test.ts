import { describe, expect, it } from 'vitest';

import {
  supportsNotificationHandler,
  supportsNotificationResponseBridge,
} from './notification-runtime';

describe('notification runtime guards', () => {
  it('disables notification bridge behavior on web', () => {
    const runtime = {
      addNotificationResponseReceivedListener() {},
      clearLastNotificationResponseAsync() {},
      getLastNotificationResponseAsync() {},
      setNotificationHandler() {},
    };

    expect(supportsNotificationHandler('web', runtime)).toBe(false);
    expect(supportsNotificationResponseBridge('web', runtime)).toBe(false);
  });

  it('requires the native notification methods for response bridging', () => {
    expect(supportsNotificationResponseBridge('ios', {})).toBe(false);
    expect(
      supportsNotificationResponseBridge('ios', {
        addNotificationResponseReceivedListener() {},
        getLastNotificationResponseAsync() {},
      }),
    ).toBe(false);
  });

  it('enables notification handling on native runtimes with the expected methods', () => {
    const runtime = {
      addNotificationResponseReceivedListener() {
        return {
          remove() {},
        };
      },
      clearLastNotificationResponseAsync() {},
      getLastNotificationResponseAsync() {},
      setNotificationHandler() {},
    };

    expect(supportsNotificationHandler('ios', runtime)).toBe(true);
    expect(supportsNotificationResponseBridge('android', runtime)).toBe(true);
  });
});
