import { describe, expect, it } from 'vitest';

import { mobileTabItems, resolveActiveMobileTab } from './mobile-tab-routes';

describe('mobile tab routes', () => {
  it('matches the Mobile 2026 tab shell plus record action contract', () => {
    expect(mobileTabItems.map((item) => item.href)).toEqual([
      '/',
      '/search',
      '/record',
      '/notifications',
      '/profile',
    ]);
    expect(mobileTabItems).toHaveLength(5);
    expect(mobileTabItems.find((item) => item.key === 'record')?.center).toBe(
      true,
    );
  });

  it('keeps drill-in routes attached to their parent tab', () => {
    expect(resolveActiveMobileTab('/')).toBe('feed');
    expect(resolveActiveMobileTab('/search')).toBe('search');
    expect(resolveActiveMobileTab('/search/query')).toBe('search');
    expect(resolveActiveMobileTab('/upload/123')).toBe('record');
    expect(resolveActiveMobileTab('/notifications/thread-1')).toBe(
      'notifications',
    );
    expect(resolveActiveMobileTab('/profile')).toBe('profile');
    expect(resolveActiveMobileTab('/profile/settings')).toBe('profile');
    expect(resolveActiveMobileTab('/auth')).toBe('profile');
    expect(resolveActiveMobileTab('/profile/uploads')).toBe('profile');
  });
});
