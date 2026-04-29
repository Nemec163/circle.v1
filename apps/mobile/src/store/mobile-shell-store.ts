import { create } from 'zustand';
import type { FeedItem, Session } from '@circle/contracts';

import type { RecordingDraft } from '../lib/recording-draft';
import type { PersistedUploadRecord } from '../lib/upload-recovery';

type MobileShellState = {
  currentSession: Session | null;
  feedSnapshot: FeedItem[];
  hydrated: boolean;
  lastUploadId: string | null;
  onboardingCompleted: boolean;
  recordingDraft: RecordingDraft | null;
  sessionResetVersion: number;
  uploadRecovery: PersistedUploadRecord[];
  sessionToken: string | null;
  clearRecordingDraft: () => void;
  bumpSessionResetVersion: () => void;
  setCurrentSession: (session: Session | null) => void;
  setFeedSnapshot: (items: FeedItem[]) => void;
  setHydrated: (hydrated: boolean) => void;
  setLastUploadId: (uploadId: string | null) => void;
  setOnboardingCompleted: (completed: boolean) => void;
  setRecordingDraft: (draft: RecordingDraft | null) => void;
  setSessionToken: (token: string | null) => void;
  setUploadRecovery: (uploads: PersistedUploadRecord[]) => void;
};

export const useMobileShellStore = create<MobileShellState>((set) => ({
  currentSession: null,
  feedSnapshot: [],
  hydrated: false,
  lastUploadId: null,
  onboardingCompleted: false,
  recordingDraft: null,
  sessionResetVersion: 0,
  uploadRecovery: [],
  sessionToken: null,
  bumpSessionResetVersion: () =>
    set((state) => ({ sessionResetVersion: state.sessionResetVersion + 1 })),
  clearRecordingDraft: () => set({ recordingDraft: null }),
  setCurrentSession: (currentSession) => set({ currentSession }),
  setFeedSnapshot: (feedSnapshot) => set({ feedSnapshot }),
  setHydrated: (hydrated) => set({ hydrated }),
  setLastUploadId: (lastUploadId) => set({ lastUploadId }),
  setOnboardingCompleted: (onboardingCompleted) => set({ onboardingCompleted }),
  setRecordingDraft: (recordingDraft) => set({ recordingDraft }),
  setSessionToken: (sessionToken) => set({ sessionToken }),
  setUploadRecovery: (uploadRecovery) => set({ uploadRecovery }),
}));
