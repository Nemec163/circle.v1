import * as SecureStore from 'expo-secure-store';

type SecureStoreLike = Pick<
  typeof SecureStore,
  'deleteItemAsync' | 'getItemAsync' | 'setItemAsync'
>;

type BrowserStorageLike = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;

type AsyncKeyValueStorageOptions = {
  browserStorage?: BrowserStorageLike | null;
  platformOs?: string;
  secureStore?: SecureStoreLike;
};

function resolveBrowserStorage(
  browserStorage: BrowserStorageLike | null | undefined,
) {
  if (browserStorage !== undefined) {
    return browserStorage;
  }

  if (typeof globalThis === 'undefined') {
    return null;
  }

  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function getDefaultPlatformOs() {
  if (
    typeof globalThis !== 'undefined' &&
    'document' in globalThis &&
    globalThis.document
  ) {
    return 'web';
  }

  return 'native';
}

export function createAsyncKeyValueStorage(
  options: AsyncKeyValueStorageOptions = {},
) {
  const secureStore = options.secureStore ?? SecureStore;
  const platformOs = options.platformOs ?? getDefaultPlatformOs();
  const browserStorage = resolveBrowserStorage(options.browserStorage);
  const memoryStorage = new Map<string, string>();

  if (platformOs !== 'web') {
    return {
      deleteItem: (key: string) => secureStore.deleteItemAsync(key),
      getItem: (key: string) => secureStore.getItemAsync(key),
      setItem: (key: string, value: string) =>
        secureStore.setItemAsync(key, value),
    };
  }

  return {
    async deleteItem(key: string) {
      if (browserStorage) {
        browserStorage.removeItem(key);
        return;
      }

      memoryStorage.delete(key);
    },
    async getItem(key: string) {
      if (browserStorage) {
        return browserStorage.getItem(key);
      }

      return memoryStorage.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      if (browserStorage) {
        browserStorage.setItem(key, value);
        return;
      }

      memoryStorage.set(key, value);
    },
  };
}

export const asyncKeyValueStorage = createAsyncKeyValueStorage();
