import { useMutation, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { type Href, useRouter } from 'expo-router';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { Icon } from '../../../src/components/mobile-chrome';
import { mobileApiClient } from '../../../src/lib/circle-api-client';
import { clearLocalSessionState } from '../../../src/lib/clear-local-session-state';
import { getProviderSummary } from '../../../src/lib/profile-presentation';
import { useMobileShellStore } from '../../../src/store/mobile-shell-store';

const supportEmail =
  process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || 'support@circle.app';
const policyLinks = {
  communityGuidelines:
    process.env.EXPO_PUBLIC_COMMUNITY_GUIDELINES_URL?.trim() ||
    'https://api.circle.nemec.app/community-guidelines',
  privacy:
    process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim() ||
    'https://api.circle.nemec.app/privacy',
  terms:
    process.env.EXPO_PUBLIC_TERMS_OF_SERVICE_URL?.trim() ||
    'https://api.circle.nemec.app/terms',
};

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentSession = useMobileShellStore((state) => state.currentSession);
  const appVersion = Constants.expoConfig?.version ?? 'development';
  const endSession = useMutation({
    mutationFn: async () => {
      await mobileApiClient.deleteSession();
    },
    onSuccess: async () => {
      await clearLocalSessionState();
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['upload-status'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
  const deleteAccount = useMutation({
    mutationFn: async () => {
      await mobileApiClient.deleteAccount();
    },
    onSuccess: async () => {
      await clearLocalSessionState();
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['upload-status'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      router.replace('/');
    },
  });

  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete account?',
      'This removes your Circle account, signs out all sessions, and removes your uploaded circles from Circle.',
      [
        { style: 'cancel', text: 'Cancel' },
        {
          onPress: () => deleteAccount.mutate(),
          style: 'destructive',
          text: 'Delete',
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} testID="screen.settings">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Pressable
            accessibilityLabel="Back"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.backButton}
            testID="settings.back"
          >
            <Icon color={colors.textPrimary} name="chevron_left" size={24} />
          </Pressable>
          <Text style={styles.topTitle}>Settings</Text>
          <View style={styles.topSpacer} />
        </View>

        <View style={styles.group}>
          <Pressable
            onPress={() => router.push('/auth' as Href)}
            style={styles.row}
            testID="settings.claim-session"
          >
            <View style={styles.rowIcon}>
              <Icon color={colors.textPrimary} name="profile" size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>
                {currentSession?.user ? 'Manage sign-in' : 'Sign in'}
              </Text>
              <Text style={styles.rowSub}>
                {currentSession?.user
                  ? getProviderSummary(currentSession.user.authProviders)
                  : 'Profile required'}
              </Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/profile/uploads')}
            style={styles.row}
            testID="settings.upload-recovery"
          >
            <View style={styles.rowIcon}>
              <Icon
                color={colors.textPrimary}
                name="hourglass_empty"
                size={18}
              />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Your uploads</Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/notifications')}
            style={styles.row}
            testID="settings.notifications"
          >
            <View style={styles.rowIcon}>
              <Icon color={colors.textPrimary} name="notifications" size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Notifications</Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>
        </View>

        <View style={styles.group}>
          <Pressable
            onPress={() =>
              void Linking.openURL(
                `mailto:${supportEmail}?subject=Circle%20support`,
              )
            }
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Icon color={colors.textPrimary} name="help_outline" size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Support</Text>
              <Text style={styles.rowSub}>{supportEmail}</Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>

          <Pressable
            onPress={() => void Linking.openURL(policyLinks.privacy)}
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Icon color={colors.textPrimary} name="lock" size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Privacy policy</Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>

          <Pressable
            onPress={() => void Linking.openURL(policyLinks.terms)}
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Icon color={colors.textPrimary} name="file_text" size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Terms of service</Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>

          <Pressable
            onPress={() =>
              void Linking.openURL(policyLinks.communityGuidelines)
            }
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Icon color={colors.textPrimary} name="shield" size={18} />
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Community guidelines</Text>
            </View>
            <Icon color={colors.textMuted} name="chevron_right" size={18} />
          </Pressable>
        </View>

        {currentSession?.user ? (
          <View style={styles.card}>
            <Pressable
              disabled={endSession.isPending || deleteAccount.isPending}
              onPress={() => endSession.mutate()}
              style={[
                styles.sessionButton,
                (endSession.isPending || deleteAccount.isPending) &&
                  styles.sessionButtonDisabled,
              ]}
            >
              <Text style={styles.sessionButtonText}>
                {endSession.isPending ? 'Signing out…' : 'Sign out'}
              </Text>
            </Pressable>
            <Pressable
              disabled={deleteAccount.isPending || endSession.isPending}
              onPress={confirmDeleteAccount}
              style={[
                styles.destructiveButton,
                (deleteAccount.isPending || endSession.isPending) &&
                  styles.sessionButtonDisabled,
              ]}
              testID="settings.delete-account"
            >
              <Text style={styles.destructiveButtonText}>
                {deleteAccount.isPending
                  ? 'Deleting account…'
                  : 'Delete account'}
              </Text>
            </Pressable>
            {endSession.error instanceof Error ? (
              <Text style={styles.errorText}>{endSession.error.message}</Text>
            ) : null}
            {deleteAccount.error instanceof Error ? (
              <Text style={styles.errorText}>
                {deleteAccount.error.message}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.label}>Version</Text>
          <Text style={styles.value}>Circle {appVersion}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: shape.tabBarHeight + 28,
  },
  topRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  topSpacer: {
    width: 48,
  },
  topTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  backButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    minWidth: 48,
    paddingHorizontal: 12,
  },
  backButtonText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  group: {
    backgroundColor: colors.surface1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    alignItems: 'center',
    borderBottomColor: 'rgba(255,255,255,0.08)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowIcon: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 10,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  rowMain: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  rowSub: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  card: {
    borderRadius: 24,
    backgroundColor: colors.surface1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 10,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  value: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 24,
  },
  metaText: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  errorText: {
    color: colors.destructive,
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
  destructiveButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderColor: colors.destructive,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  destructiveButtonText: {
    color: colors.destructive,
    fontSize: 15,
    fontWeight: '600',
  },
});
