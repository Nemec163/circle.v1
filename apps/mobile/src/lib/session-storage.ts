import * as SecureStore from 'expo-secure-store';

const SESSION_TOKEN_KEY = 'circle.session-token';

export const sessionStorage = {
  clearToken: async () => SecureStore.deleteItemAsync(SESSION_TOKEN_KEY),
  getToken: async () => SecureStore.getItemAsync(SESSION_TOKEN_KEY),
  setToken: async (token: string) =>
    SecureStore.setItemAsync(SESSION_TOKEN_KEY, token),
};
