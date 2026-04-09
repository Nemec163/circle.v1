import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  deleteItemAsync: vi.fn(async () => undefined),
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
}));

import { createAsyncKeyValueStorage } from './async-key-value-storage';

function createBrowserStorage() {
  const values = new Map<string, string>();

  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

describe('async key value storage', () => {
  it('uses browser storage on web when local persistence is available', async () => {
    const browserStorage = createBrowserStorage();
    const storage = createAsyncKeyValueStorage({
      browserStorage,
      platformOs: 'web',
    });

    await storage.setItem('circle.token', 'abc123');
    expect(await storage.getItem('circle.token')).toBe('abc123');

    await storage.deleteItem('circle.token');
    expect(await storage.getItem('circle.token')).toBeNull();
  });

  it('falls back to in-memory storage on web when localStorage is unavailable', async () => {
    const storage = createAsyncKeyValueStorage({
      browserStorage: null,
      platformOs: 'web',
    });

    await storage.setItem('circle.token', 'abc123');
    expect(await storage.getItem('circle.token')).toBe('abc123');

    await storage.deleteItem('circle.token');
    expect(await storage.getItem('circle.token')).toBeNull();
  });

  it('delegates to expo secure store on native platforms', async () => {
    const secureStore = {
      deleteItemAsync: vi.fn(async () => undefined),
      getItemAsync: vi.fn(async () => 'native-token'),
      setItemAsync: vi.fn(async () => undefined),
    };
    const storage = createAsyncKeyValueStorage({
      platformOs: 'ios',
      secureStore,
    });

    expect(await storage.getItem('circle.token')).toBe('native-token');
    await storage.setItem('circle.token', 'abc123');
    await storage.deleteItem('circle.token');

    expect(secureStore.getItemAsync).toHaveBeenCalledWith('circle.token');
    expect(secureStore.setItemAsync).toHaveBeenCalledWith(
      'circle.token',
      'abc123',
    );
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('circle.token');
  });
});
