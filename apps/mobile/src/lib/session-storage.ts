import { asyncKeyValueStorage } from './async-key-value-storage';

const SESSION_TOKEN_KEY = 'circle.session-token';

export const sessionStorage = {
  clearToken: async () => asyncKeyValueStorage.deleteItem(SESSION_TOKEN_KEY),
  getToken: async () => asyncKeyValueStorage.getItem(SESSION_TOKEN_KEY),
  setToken: async (token: string) =>
    asyncKeyValueStorage.setItem(SESSION_TOKEN_KEY, token),
};
