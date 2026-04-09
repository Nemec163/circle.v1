import { asyncKeyValueStorage } from './async-key-value-storage';
import {
  parseRecordingDraft,
  serializeRecordingDraft,
  type RecordingDraft,
} from './recording-draft';

const RECORDING_DRAFT_KEY = 'circle.recording-draft';

export const recordingDraftStorage = {
  clearDraft: async () => asyncKeyValueStorage.deleteItem(RECORDING_DRAFT_KEY),
  getDraft: async (): Promise<RecordingDraft | null> =>
    parseRecordingDraft(
      await asyncKeyValueStorage.getItem(RECORDING_DRAFT_KEY),
    ),
  setDraft: async (draft: RecordingDraft) =>
    asyncKeyValueStorage.setItem(
      RECORDING_DRAFT_KEY,
      serializeRecordingDraft(draft),
    ),
};
