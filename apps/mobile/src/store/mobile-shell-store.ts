import { create } from 'zustand';

type MobileShellState = {
  hydrated: boolean;
  lastUploadId: string | null;
  sessionToken: string | null;
  setHydrated: (hydrated: boolean) => void;
  setLastUploadId: (uploadId: string | null) => void;
  setSessionToken: (token: string | null) => void;
};

export const useMobileShellStore = create<MobileShellState>((set) => ({
  hydrated: false,
  lastUploadId: null,
  sessionToken: null,
  setHydrated: (hydrated) => set({ hydrated }),
  setLastUploadId: (lastUploadId) => set({ lastUploadId }),
  setSessionToken: (sessionToken) => set({ sessionToken }),
}));
