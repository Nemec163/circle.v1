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
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../../../src/components/app-button';
import { AppHeader } from '../../../src/components/app-header';
import { getBottomNavContentInset } from '../../../src/components/bottom-nav';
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
  const insets = useSafeAreaInsets();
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
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.safeArea}
      testID="screen.settings"
    >
      <AppHeader
        leadingAccessibilityLabel="Back"
        leadingTestID="settings.back"
        mode="toolbar"
        title="Settings"
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
      >
        <Text style={styles.sectionHeader}>Account</Text>
        <View style={styles.group}>
          <Pressable
            accessibilityLabel={
              currentSession?.user ? 'Manage sign-in' : 'Sign in'
            }
            accessibilityRole="button"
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
            accessibilityLabel="Your uploads"
            accessibilityRole="button"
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
            accessibilityLabel="Notifications"
            accessibilityRole="button"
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

        <Text style={styles.sectionHeader}>Help</Text>
        <View style={styles.group}>
          <Pressable
            accessibilityLabel="Support"
            accessibilityRole="button"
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
            accessibilityLabel="Privacy policy"
            accessibilityRole="button"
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
            accessibilityLabel="Terms of service"
            accessibilityRole="button"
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
            accessibilityLabel="Community guidelines"
            accessibilityRole="button"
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
            <AppButton
              disabled={endSession.isPending || deleteAccount.isPending}
              label={endSession.isPending ? 'Signing out…' : 'Sign out'}
              loading={endSession.isPending}
              onPress={() => endSession.mutate()}
              surface="solid"
              variant="secondary"
            />
            <AppButton
              disabled={deleteAccount.isPending || endSession.isPending}
              label={
                deleteAccount.isPending ? 'Deleting account…' : 'Delete account'
              }
              loading={deleteAccount.isPending}
              onPress={confirmDeleteAccount}
              testID="settings.delete-account"
              variant="destructive"
            />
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

        <Text style={styles.sectionHeader}>About</Text>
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
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  sectionHeader: {
    ...typography.footnote,
    color: colors.textSecondary,
    paddingHorizontal: 4,
    paddingTop: 8,
  },
  group: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    alignItems: 'center',
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    minHeight: 44,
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
    ...typography.body,
    color: colors.textPrimary,
  },
  rowSub: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  card: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
    padding: 18,
  },
  label: {
    ...typography.footnote,
    color: colors.textSecondary,
    letterSpacing: 0.8,
  },
  value: {
    ...typography.body,
    color: colors.textPrimary,
  },
  metaText: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  errorText: {
    ...typography.footnote,
    color: colors.destructive,
  },
});
