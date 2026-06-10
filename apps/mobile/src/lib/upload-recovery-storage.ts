import type { UploadIntent, UploadStatus } from '@circle/contracts';

import { asyncKeyValueStorage } from './async-key-value-storage';
import {
  parsePersistedUploads,
  persistUploadIntent,
  persistUploadStatuses,
  persistUploadStatus,
  removePersistedUpload,
  serializePersistedUploads,
  type PersistedUploadRecord,
} from './upload-recovery';

const UPLOAD_RECOVERY_KEY = 'circle.upload-recovery';

function getUploadRecoveryStorageKey(sessionToken: string) {
  return `${UPLOAD_RECOVERY_KEY}.${sessionToken}`;
}

export const uploadRecoveryStorage = {
  async clearLegacyUploads() {
    await asyncKeyValueStorage.deleteItem(UPLOAD_RECOVERY_KEY);
  },
  async getUploads(sessionToken: string | null | undefined) {
    if (!sessionToken) {
      await this.clearLegacyUploads();
      return [];
    }

    const scopedKey = getUploadRecoveryStorageKey(sessionToken);
    const [scopedUploads, legacyUploads] = await Promise.all([
      asyncKeyValueStorage.getItem(scopedKey),
      asyncKeyValueStorage.getItem(UPLOAD_RECOVERY_KEY),
    ]);

    const parsedScopedUploads = parsePersistedUploads(scopedUploads);

    if (parsedScopedUploads.length > 0 || !legacyUploads) {
      return parsedScopedUploads;
    }

    const parsedLegacyUploads = parsePersistedUploads(legacyUploads);

    if (parsedLegacyUploads.length === 0) {
      await this.clearLegacyUploads();
      return [];
    }

    await this.setUploads(sessionToken, parsedLegacyUploads);
    await this.clearLegacyUploads();
    return parsedLegacyUploads;
  },
  async setUploads(
    sessionToken: string | null | undefined,
    uploads: PersistedUploadRecord[],
  ) {
    if (!sessionToken) {
      return;
    }

    await asyncKeyValueStorage.setItem(
      getUploadRecoveryStorageKey(sessionToken),
      serializePersistedUploads(uploads),
    );
  },
  async persistIntent(
    sessionToken: string | null | undefined,
    intent: UploadIntent,
    updatedAt: string,
  ) {
    const uploads = await this.getUploads(sessionToken);
    const nextUploads = persistUploadIntent(uploads, intent, updatedAt);
    await this.setUploads(sessionToken, nextUploads);
    return nextUploads;
  },
  async persistStatus(
    sessionToken: string | null | undefined,
    status: UploadStatus,
  ) {
    const uploads = await this.getUploads(sessionToken);
    const nextUploads = persistUploadStatus(uploads, status);
    await this.setUploads(sessionToken, nextUploads);
    return nextUploads;
  },
  async removeUpload(
    sessionToken: string | null | undefined,
    uploadId: string,
  ) {
    const uploads = await this.getUploads(sessionToken);
    const nextUploads = removePersistedUpload(uploads, uploadId);
    await this.setUploads(sessionToken, nextUploads);
    return nextUploads;
  },
  async persistStatuses(
    sessionToken: string | null | undefined,
    statuses: UploadStatus[],
  ) {
    const uploads = await this.getUploads(sessionToken);
    const nextUploads = persistUploadStatuses(uploads, statuses);
    await this.setUploads(sessionToken, nextUploads);
    return nextUploads;
  },
};
