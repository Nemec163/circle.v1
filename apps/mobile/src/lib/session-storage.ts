import { SessionSchema, type Session } from '@circle/contracts';

import { asyncKeyValueStorage } from './async-key-value-storage';

const SESSION_SNAPSHOT_KEY = 'circle.session-snapshot';
const SESSION_TOKEN_KEY = 'circle.session-token';

export const sessionStorage = {
  clearToken: async () => {
    await Promise.all([
      asyncKeyValueStorage.deleteItem(SESSION_TOKEN_KEY),
      asyncKeyValueStorage.deleteItem(SESSION_SNAPSHOT_KEY),
    ]);
  },
  getSession: async () => {
    const raw = await asyncKeyValueStorage.getItem(SESSION_SNAPSHOT_KEY);

    if (!raw) {
      return null;
    }

    try {
      return SessionSchema.parse(JSON.parse(raw) as Session);
    } catch {
      await asyncKeyValueStorage.deleteItem(SESSION_SNAPSHOT_KEY);
      return null;
    }
  },
  getToken: async () => asyncKeyValueStorage.getItem(SESSION_TOKEN_KEY),
  setRecord: async (record: { session: Session; token: string }) => {
    await Promise.all([
      asyncKeyValueStorage.setItem(SESSION_TOKEN_KEY, record.token),
      asyncKeyValueStorage.setItem(
        SESSION_SNAPSHOT_KEY,
        JSON.stringify(record.session),
      ),
    ]);
  },
  setSession: async (session: Session) =>
    asyncKeyValueStorage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(session)),
  setToken: async (token: string) =>
    asyncKeyValueStorage.setItem(SESSION_TOKEN_KEY, token),
};
