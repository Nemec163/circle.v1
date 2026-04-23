import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { mobileApiClient } from '../src/lib/circle-api-client';
import { clearLocalSessionState } from '../src/lib/clear-local-session-state';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function SettingsScreen() {
  const queryClient = useQueryClient();
  const currentSession = useMobileShellStore((state) => state.currentSession);
  const endSession = useMutation({
    mutationFn: async () => {
      await mobileApiClient.deleteSession();
    },
    onSuccess: async () => {
      await clearLocalSessionState();
      await queryClient.invalidateQueries({ queryKey: ['bootstrap-session'] });
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['upload-status'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  return (
    <ScreenShell
      eyebrow="Settings"
      title="Keep it simple"
      description="Support, recovery, and app info belong here without crowding the tab bar."
      withBottomNav={false}
    >
      <View style={styles.card}>
        <Text style={styles.label}>App</Text>
        <Text style={styles.value}>Circle</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Session</Text>
        <Text style={styles.value}>
          {currentSession?.user
            ? 'This device is attached to your Circle profile right now. End the current session here before switching accounts.'
            : 'Upload history stays available on this device while you keep using this session.'}
        </Text>
        <Pressable
          disabled={endSession.isPending}
          onPress={() => endSession.mutate()}
          style={[
            styles.sessionButton,
            endSession.isPending && styles.sessionButtonDisabled,
          ]}
        >
          <Text style={styles.sessionButtonText}>
            {endSession.isPending
              ? 'Ending current session...'
              : currentSession?.user
                ? 'Sign out'
                : 'Reset anonymous session'}
          </Text>
        </Pressable>
        {endSession.isSuccess ? (
          <Text style={styles.metaText}>
            Current session ended. Circle will create a fresh anonymous session
            the next time it opens.
          </Text>
        ) : null}
        {endSession.error instanceof Error ? (
          <Text style={styles.metaText}>{endSession.error.message}</Text>
        ) : null}
      </View>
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
  metaText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  sessionButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: 999,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  sessionButtonDisabled: {
    opacity: 0.6,
  },
  sessionButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
  },
  value: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 24,
  },
});
