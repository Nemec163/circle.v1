import { useEffect, useRef, useState } from 'react';

import * as Network from 'expo-network';
import { Link, useLocalSearchParams } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AppState,
  type AppStateStatus,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../../src/components/screen-shell';
import { useUploadStatus } from '../../src/hooks/use-upload-status';
import { useRuntimeConfig } from '../../src/hooks/use-runtime-config';
import { mobileApiClient } from '../../src/lib/circle-api-client';
import { uploadRecordingDraft } from '../../src/lib/direct-upload';
import { recordingDraftStorage } from '../../src/lib/recording-draft-storage';
import { getUploadModerationLabel } from '../../src/lib/upload-status-ui';
import { getUploadDetailState } from '../../src/lib/upload-detail-state';
import { useMobileShellStore } from '../../src/store/mobile-shell-store';

export default function UploadDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const queryClient = useQueryClient();
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const autoUploadStartedForIdRef = useRef<string | null>(null);
  const configQuery = useRuntimeConfig(true);
  const uploadQuery = useUploadStatus(id);
  const uploadStatus = uploadQuery.data;
  const isShowingLocalRecovery = uploadQuery.isError && Boolean(uploadStatus);
  const linkedDraft = useMobileShellStore((state) =>
    state.recordingDraft?.linkedUploadId === id ? state.recordingDraft : null,
  );
  const persistedUpload = useMobileShellStore((state) =>
    state.uploadRecovery.find((upload) => upload.uploadId === id),
  );
  const clearRecordingDraft = useMobileShellStore(
    (state) => state.clearRecordingDraft,
  );
  const [uploadProgress, setUploadProgress] = useState(0);
  const hasLinkedDraft = Boolean(linkedDraft);
  const uploadDraft = useMutation({
    mutationFn: async () => {
      if (!id || !persistedUpload || !linkedDraft) {
        throw new Error(
          'Record a draft first, then create a fresh upload slot before sending bytes.',
        );
      }

      await uploadRecordingDraft({
        draft: linkedDraft,
        expiresAt: persistedUpload.expiresAt,
        onProgress: setUploadProgress,
        uploadUrl: persistedUpload.uploadUrl,
      });

      clearRecordingDraft();
      await recordingDraftStorage.clearDraft();

      try {
        await mobileApiClient.markUploadClientComplete(id);
        return { hintAccepted: true as const };
      } catch {
        return { hintAccepted: false as const };
      }
    },
    onError: () => {
      setUploadProgress(0);
    },
    onSuccess: async () => {
      setUploadProgress(1);
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['upload-status', id] });
    },
  });
  const isUploading = uploadDraft.isPending;
  const uploadProgressPercent = Math.max(1, Math.round(uploadProgress * 100));
  const detailState = getUploadDetailState({
    failureMessage: uploadStatus?.failureMessage,
    hasLinkedDraft,
    hasUploadTarget: Boolean(persistedUpload?.uploadUrl),
    isErrorWithoutStatus: uploadQuery.isError && !uploadStatus,
    isLoadingWithoutStatus: uploadQuery.isLoading && !uploadStatus,
    isUploading,
    moderationStatus: uploadStatus?.moderationStatus,
    progressPercent: uploadProgressPercent,
    status: uploadStatus?.status,
  });

  useEffect(() => {
    if (
      !id ||
      !detailState.showUploadButton ||
      !persistedUpload?.uploadUrl ||
      !linkedDraft ||
      uploadDraft.isPending
    ) {
      return;
    }

    if (autoUploadStartedForIdRef.current === id) {
      return;
    }

    autoUploadStartedForIdRef.current = id;
    uploadDraft.mutate();
  }, [
    detailState.showUploadButton,
    id,
    linkedDraft,
    persistedUpload?.uploadUrl,
    uploadDraft,
    uploadDraft.isPending,
  ]);

  useEffect(() => {
    if (!uploadDraft.isError || !detailState.showUploadButton) {
      return;
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      const becameActive =
        appStateRef.current.match(/inactive|background/) &&
        nextState === 'active';

      appStateRef.current = nextState;

      if (!becameActive || uploadDraft.isPending) {
        return;
      }

      void Network.getNetworkStateAsync().then((networkState) => {
        const hasConnectivity =
          networkState.isConnected &&
          networkState.isInternetReachable !== false;

        if (hasConnectivity) {
          uploadDraft.mutate();
        }
      });
    });

    return () => {
      subscription.remove();
    };
  }, [
    detailState.showUploadButton,
    uploadDraft,
    uploadDraft.isError,
    uploadDraft.isPending,
  ]);

  return (
    <ScreenShell
      eyebrow="Upload status"
      title={detailState.title}
      description={
        configQuery.data?.copy.moderationNotice ??
        'Uploads may stay visible to you while under review.'
      }
      withBottomNav={false}
    >
      <View style={styles.card}>
        <Text style={styles.label}>Current upload</Text>
        <Text style={styles.value}>{id ?? 'missing'}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Status</Text>
        <Text style={styles.value}>{detailState.label}</Text>
        <Text style={styles.body}>{detailState.copy}</Text>
        {detailState.showProgressBar ? (
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.max(uploadProgress, 0.04) * 100}%`,
                },
              ]}
            />
          </View>
        ) : null}
        {isShowingLocalRecovery ? (
          <Text style={styles.body}>
            Showing the last status saved on this device until the server is
            reachable again.
          </Text>
        ) : null}
        {uploadDraft.isSuccess && !uploadDraft.data.hintAccepted ? (
          <Text style={styles.body}>
            The draft finished uploading. Server status may stay behind until
            webhook truth catches up.
          </Text>
        ) : null}
        {uploadDraft.isError ? (
          <Text style={styles.errorText}>
            {uploadDraft.error instanceof Error
              ? uploadDraft.error.message
              : 'The draft could not be uploaded.'}
          </Text>
        ) : null}
        {uploadDraft.isError && detailState.showUploadButton ? (
          <Text style={styles.body}>
            Keep the draft on this screen. Circle will retry when you return to
            the app with connectivity, or you can retry manually now.
          </Text>
        ) : null}
      </View>
      {detailState.showLocalDraftCard ? (
        <View style={styles.card}>
          <Text style={styles.label}>Local draft</Text>
          <Text style={styles.body}>{detailState.localDraftCopy}</Text>
          {linkedDraft ? (
            <Text style={styles.value}>{linkedDraft.uri}</Text>
          ) : null}
        </View>
      ) : null}
      {uploadStatus ? (
        <View style={styles.card}>
          <Text style={styles.label}>Moderation</Text>
          <Text style={styles.value}>
            {getUploadModerationLabel(uploadStatus.moderationStatus)}
          </Text>
        </View>
      ) : null}
      {detailState.showUploadButton ? (
        <Pressable
          disabled={isUploading}
          onPress={() => uploadDraft.mutate()}
          style={[
            styles.primaryButton,
            isUploading && styles.primaryButtonDisabled,
          ]}
        >
          <Text style={styles.primaryButtonText}>
            {isUploading
              ? `Uploading ${uploadProgressPercent}%`
              : uploadDraft.isError
                ? 'Retry upload'
                : 'Send saved draft'}
          </Text>
        </Pressable>
      ) : null}
      {detailState.showRecordNewDraftLink ? (
        <Link href="/record" style={styles.linkChip}>
          Record a new draft
        </Link>
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 20,
    gap: 8,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  value: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  body: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
    lineHeight: 20,
  },
  linkChip: {
    alignSelf: 'flex-start',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.textPrimary,
  },
});
