import { useMutation, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { type Href, useRouter } from 'expo-router';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@circle/design-tokens';

import { mobileApiClient } from '../src/lib/circle-api-client';
import { clearLocalSessionState } from '../src/lib/clear-local-session-state';
import { getProviderSummary } from '../src/lib/profile-presentation';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

const supportEmail =
  process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || 'support@circle.app';
const policyLinks = {
  communityGuidelines:
    process.env.EXPO_PUBLIC_COMMUNITY_GUIDELINES_URL?.trim() ||
    'https://circle.app/community-guidelines',
  privacy:
    process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim() ||
    'https://circle.app/privacy',
  terms:
    process.env.EXPO_PUBLIC_TERMS_OF_SERVICE_URL?.trim() ||
    'https://circle.app/terms',
};

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentSession = useMobileShellStore((state) => state.currentSession);
  const appVersion = Constants.expoConfig?.version ?? 'development';
  const appVariant = String(
    Constants.expoConfig?.extra?.appVariant ?? 'development',
  );
  const buildVersion = Constants.nativeBuildVersion ?? 'local';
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

  return (
    <SafeAreaView style={styles.safeArea} testID="screen.settings">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.replace('/profile')}
            style={styles.backButton}
            testID="settings.back"
          >
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
          <Text style={styles.topTitle}>Settings</Text>
          <View style={styles.topSpacer} />
        </View>

        <View style={styles.hero}>
          <Text style={styles.eyebrow}>Settings</Text>
          <Text style={styles.title}>Keep it simple</Text>
          <Text style={styles.description}>
            Support, recovery, and account controls belong here without crowding
            the tab bar or weakening the required sign-in path.
          </Text>
        </View>

        <View style={styles.group}>
          <Pressable
            onPress={() => router.push('/auth' as Href)}
            style={styles.row}
            testID="settings.claim-session"
          >
            <View style={styles.rowIcon}>
              <Text style={styles.rowIconText}>◎</Text>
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
            <Text style={styles.rowTrail}>›</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/uploads')}
            style={styles.row}
            testID="settings.upload-recovery"
          >
            <View style={styles.rowIcon}>
              <Text style={styles.rowIconText}>◌</Text>
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Upload recovery</Text>
              <Text style={styles.rowSub}>
                Reopen publishing, review, and rejection states.
              </Text>
            </View>
            <Text style={styles.rowTrail}>›</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/notifications')}
            style={styles.row}
            testID="settings.notifications"
          >
            <View style={styles.rowIcon}>
              <Text style={styles.rowIconText}>◔</Text>
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Notifications</Text>
              <Text style={styles.rowSub}>
                Review activity and moderation updates.
              </Text>
            </View>
            <Text style={styles.rowTrail}>›</Text>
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
              <Text style={styles.rowIconText}>?</Text>
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Support</Text>
              <Text style={styles.rowSub}>{supportEmail}</Text>
            </View>
            <Text style={styles.rowTrail}>›</Text>
          </Pressable>

          <Pressable
            onPress={() => void Linking.openURL(policyLinks.privacy)}
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Text style={styles.rowIconText}>p</Text>
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Privacy policy</Text>
              <Text style={styles.rowSub}>
                Data use, deletion scope, and privacy requests.
              </Text>
            </View>
            <Text style={styles.rowTrail}>›</Text>
          </Pressable>

          <Pressable
            onPress={() => void Linking.openURL(policyLinks.terms)}
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Text style={styles.rowIconText}>t</Text>
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Terms of service</Text>
              <Text style={styles.rowSub}>
                The rules for using Circle during beta.
              </Text>
            </View>
            <Text style={styles.rowTrail}>›</Text>
          </Pressable>

          <Pressable
            onPress={() =>
              void Linking.openURL(policyLinks.communityGuidelines)
            }
            style={styles.row}
          >
            <View style={styles.rowIcon}>
              <Text style={styles.rowIconText}>!</Text>
            </View>
            <View style={styles.rowMain}>
              <Text style={styles.rowLabel}>Community guidelines</Text>
              <Text style={styles.rowSub}>
                What is allowed in public circles and moderation review.
              </Text>
            </View>
            <Text style={styles.rowTrail}>›</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Session</Text>
          <Text style={styles.value}>
            {currentSession?.user
              ? 'This device is attached to your Circle profile right now. End the current session here before switching accounts.'
              : 'Sign in again to restore access to feed, uploads, and notifications.'}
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
                  : 'Sign in required'}
            </Text>
          </Pressable>
          {endSession.isSuccess ? (
            <Text style={styles.metaText}>
              Current session ended. Circle will ask you to sign in before the
              app opens again.
            </Text>
          ) : null}
          {endSession.error instanceof Error ? (
            <Text style={styles.errorText}>{endSession.error.message}</Text>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>App</Text>
          <Text style={styles.value}>Circle {appVersion}</Text>
          <Text style={styles.metaText}>
            Build {buildVersion}. Variant {appVariant}. Onboarding and sign-in
            are required before app access.
          </Text>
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
    paddingBottom: 48,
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
  hero: {
    gap: 10,
    paddingTop: 8,
  },
  eyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  description: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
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
  rowIconText: {
    color: colors.textPrimary,
    fontSize: 16,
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
  rowTrail: {
    color: colors.textMuted,
    fontSize: 20,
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
});
