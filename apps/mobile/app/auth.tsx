import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';

import { colors, shape } from '@circle/design-tokens';

import { TopNav } from '../src/components/mobile-chrome';
import { useClaimSession } from '../src/hooks/use-claim-session';
import {
  useEmailSessionAuth,
  type EmailSessionAuthMode,
} from '../src/hooks/use-email-session-auth';
import {
  getProviderLabel,
  getProviderSummary,
} from '../src/lib/profile-presentation';
import {
  isAppleSessionClaimAvailable,
  SessionClaimCancelledError,
} from '../src/lib/session-claim';
import { getGoogleSessionClaimAvailability } from '../src/lib/session-claim-availability';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function AuthScreen() {
  const router = useRouter();
  const currentSession = useMobileShellStore((state) => state.currentSession);
  const claimSession = useClaimSession();
  const emailSessionAuth = useEmailSessionAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [appleAvailabilityChecked, setAppleAvailabilityChecked] = useState(
    Platform.OS !== 'ios',
  );
  const [emailMode, setEmailMode] = useState<EmailSessionAuthMode>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let mounted = true;

    if (Platform.OS !== 'ios') {
      setAppleAvailabilityChecked(true);
      return () => {
        mounted = false;
      };
    }

    void isAppleSessionClaimAvailable().then((available) => {
      if (mounted) {
        setAppleAvailable(available);
        setAppleAvailabilityChecked(true);
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  const sessionUser = currentSession?.user ?? null;
  const hasPasswordProvider =
    sessionUser?.authProviders.includes('password') ?? false;
  const mutationError =
    claimSession.error instanceof SessionClaimCancelledError
      ? null
      : claimSession.error instanceof Error
        ? claimSession.error.message
        : null;
  const emailAuthError =
    emailSessionAuth.error instanceof Error
      ? emailSessionAuth.error.message
      : null;
  const pendingProvider = claimSession.variables;
  const emailPendingMode = emailSessionAuth.variables?.mode;
  const providerBusy = claimSession.isPending || emailSessionAuth.isPending;
  const googleAvailability = useMemo(
    () => getGoogleSessionClaimAvailability(Platform.OS),
    [],
  );
  const showEmailAuthForm = !hasPasswordProvider;
  const emailTitle = sessionUser
    ? 'Add email recovery'
    : emailMode === 'register'
      ? 'Create account with email'
      : 'Sign in with email';
  const emailCopy = sessionUser
    ? 'Add a password-backed recovery option so this Circle profile stays recoverable even when provider sign-in is unavailable.'
    : emailMode === 'register'
      ? 'Create your Circle profile before entering the app.'
      : 'Sign into an existing Circle profile from this device.';
  const googleHint = useMemo(() => {
    if (!googleAvailability.available) {
      return `${googleAvailability.reason} Use email sign-in to continue.`;
    }

    return sessionUser
      ? 'Attach Google to this Circle identity for cross-device recovery.'
      : 'Use Google to create or open your Circle profile.';
  }, [googleAvailability, sessionUser]);
  const appleHint = useMemo(() => {
    if (Platform.OS === 'web') {
      return 'Apple sign-in requires a supported iOS build. Web keeps email fallback instead.';
    }

    if (Platform.OS === 'android') {
      return 'Apple sign-in requires a supported iOS build.';
    }

    if (!appleAvailabilityChecked) {
      return 'Checking whether Apple sign-in is available on this build.';
    }

    if (!appleAvailable) {
      return 'Apple sign-in is unavailable on this build right now.';
    }

    return sessionUser
      ? 'Attach Apple as another recovery method for this Circle identity.'
      : 'Use Apple to create or open your Circle profile.';
  }, [appleAvailabilityChecked, appleAvailable, sessionUser]);

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.screen}
      testID="screen.auth"
    >
      <TopNav
        left={
          sessionUser ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/profile')}
              style={({ pressed }) => [
                styles.navButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.navButtonText}>Back</Text>
            </Pressable>
          ) : null
        }
        right={
          sessionUser ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/')}
              style={({ pressed }) => [
                styles.navButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.navButtonText}>Feed</Text>
            </Pressable>
          ) : null
        }
        title="auth"
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>Auth</Text>
          <Text style={styles.title}>
            {sessionUser ? 'Manage this Circle identity' : 'Sign in to Circle'}
          </Text>
          <Text style={styles.description}>
            {sessionUser
              ? 'Your uploads and notifications already follow this profile. Add recovery methods here when needed.'
              : 'One signed-in profile owns your feed history, uploads, moderation state, and notifications from the first open.'}
          </Text>
        </View>

        <View style={styles.statusCard}>
          <Text style={styles.cardEyebrow}>
            {sessionUser ? 'Connected sign-ins' : 'Current mode'}
          </Text>
          <Text style={styles.cardTitle}>
            {sessionUser
              ? getProviderSummary(sessionUser.authProviders)
              : 'Sign-in is required'}
          </Text>
          <Text style={styles.cardCopy}>
            {sessionUser
              ? 'This device is already attached to your Circle profile. Add recovery methods here as needed.'
              : 'Circle no longer creates anonymous device sessions. Continue with a provider or email before opening the app.'}
          </Text>
          {sessionUser ? (
            <View style={styles.providerChipRow}>
              {sessionUser.authProviders.map((provider) => (
                <View key={provider} style={styles.providerChip}>
                  <Text style={styles.providerChipText}>
                    {getProviderLabel(provider)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={styles.passiveChip}>
              <Text style={styles.passiveChipText}>Profile required</Text>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardEyebrow}>Provider sign-in</Text>
          <Text style={styles.cardTitle}>Google and Apple</Text>
          <Text style={styles.cardCopy}>
            Provider actions create or open your Circle profile. Email remains
            available when provider sign-in is not configured for this build.
          </Text>

          <View style={styles.providerSection}>
            <View style={styles.providerHeader}>
              <View style={styles.providerBadge}>
                <Text style={styles.providerBadgeText}>G</Text>
              </View>
              <View style={styles.providerHeaderCopy}>
                <Text style={styles.providerName}>Google</Text>
                <Text style={styles.providerHint}>{googleHint}</Text>
              </View>
            </View>
            {googleAvailability.available ? (
              <Pressable
                accessibilityRole="button"
                disabled={providerBusy}
                onPress={() =>
                  claimSession.mutate('google', {
                    onSuccess: () => {
                      if (!sessionUser) {
                        router.replace('/');
                      }
                    },
                  })
                }
                style={({ pressed }) => [
                  styles.googleButton,
                  providerBusy && styles.providerButtonDisabled,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.googleButtonText}>
                  Continue with Google
                </Text>
              </Pressable>
            ) : (
              <View style={styles.providerUnavailable}>
                <Text style={styles.providerUnavailableText}>
                  Unavailable here
                </Text>
              </View>
            )}
          </View>

          <View style={styles.providerSection}>
            <View style={styles.providerHeader}>
              <View style={styles.providerBadge}>
                <Text style={styles.providerBadgeText}>A</Text>
              </View>
              <View style={styles.providerHeaderCopy}>
                <Text style={styles.providerName}>Apple</Text>
                <Text style={styles.providerHint}>{appleHint}</Text>
              </View>
            </View>
            {Platform.OS === 'ios' && appleAvailable ? (
              <AppleAuthentication.AppleAuthenticationButton
                buttonStyle={
                  AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                }
                buttonType={
                  AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                }
                cornerRadius={shape.buttonRadius}
                onPress={() => {
                  if (!providerBusy) {
                    claimSession.mutate('apple', {
                      onSuccess: () => {
                        if (!sessionUser) {
                          router.replace('/');
                        }
                      },
                    });
                  }
                }}
                style={[
                  styles.appleButton,
                  providerBusy && styles.providerButtonDisabled,
                ]}
              />
            ) : (
              <View style={styles.providerUnavailable}>
                <Text style={styles.providerUnavailableText}>
                  {Platform.OS === 'ios' && !appleAvailabilityChecked
                    ? 'Checking availability'
                    : 'Unavailable here'}
                </Text>
              </View>
            )}
          </View>

          {claimSession.isPending ? (
            <View style={styles.pendingRow}>
              <ActivityIndicator color={colors.textPrimary} />
              <Text style={styles.pendingText}>
                {pendingProvider === 'apple'
                  ? 'Linking Apple sign-in now.'
                  : 'Linking Google sign-in now.'}
              </Text>
            </View>
          ) : null}

          {mutationError ? (
            <Text style={styles.errorText}>{mutationError}</Text>
          ) : null}
        </View>

        {showEmailAuthForm ? (
          <View style={styles.card}>
            <Text style={styles.cardEyebrow}>{emailTitle}</Text>
            <Text style={styles.cardTitle}>Email fallback</Text>
            <Text style={styles.cardCopy}>{emailCopy}</Text>

            <View style={styles.form}>
              {emailMode === 'register' || sessionUser ? (
                <TextInput
                  autoCapitalize="words"
                  autoCorrect={false}
                  editable={!emailSessionAuth.isPending}
                  onChangeText={setDisplayName}
                  placeholder="Display name"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.input}
                  testID="auth.display-name"
                  value={displayName}
                />
              ) : null}
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                editable={!emailSessionAuth.isPending}
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="Email"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
                testID="auth.email"
                value={email}
              />
              <TextInput
                autoCapitalize="none"
                autoComplete={
                  emailMode === 'register' ? 'new-password' : 'password'
                }
                autoCorrect={false}
                editable={!emailSessionAuth.isPending}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={colors.textSecondary}
                secureTextEntry
                style={styles.input}
                testID="auth.password"
                value={password}
              />

              <View style={styles.formActions}>
                {!sessionUser ? (
                  <Pressable
                    disabled={emailSessionAuth.isPending}
                    onPress={() =>
                      setEmailMode((currentMode) =>
                        currentMode === 'register' ? 'login' : 'register',
                      )
                    }
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      emailSessionAuth.isPending && styles.disabledButton,
                      pressed && styles.buttonPressed,
                    ]}
                    testID="auth.email-mode-toggle"
                  >
                    <Text style={styles.secondaryButtonText}>
                      {emailMode === 'register'
                        ? 'Use existing account'
                        : 'Create new account'}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  disabled={emailSessionAuth.isPending}
                  onPress={() =>
                    emailSessionAuth.mutate(
                      {
                        displayName: displayName.trim() || undefined,
                        email,
                        mode: sessionUser ? 'register' : emailMode,
                        password,
                      },
                      {
                        onSuccess: () => {
                          if (!sessionUser) {
                            router.replace('/');
                          }
                        },
                      },
                    )
                  }
                  style={({ pressed }) => [
                    styles.primaryButton,
                    emailSessionAuth.isPending && styles.disabledButton,
                    pressed && styles.buttonPressed,
                  ]}
                  testID="auth.email-submit"
                >
                  <Text style={styles.primaryButtonText}>
                    {sessionUser
                      ? 'Add email sign-in'
                      : emailMode === 'register'
                        ? 'Create account'
                        : 'Sign in'}
                  </Text>
                </Pressable>
              </View>

              {emailSessionAuth.isPending ? (
                <View style={styles.pendingRow}>
                  <ActivityIndicator color={colors.textPrimary} />
                  <Text style={styles.pendingText}>
                    {sessionUser || emailPendingMode === 'register'
                      ? 'Securing email sign-in now.'
                      : 'Signing into your Circle profile now.'}
                  </Text>
                </View>
              ) : null}

              {emailAuthError ? (
                <Text style={styles.errorText}>{emailAuthError}</Text>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardEyebrow}>Email fallback</Text>
            <Text style={styles.cardTitle}>Already connected</Text>
            <Text style={styles.cardCopy}>
              Email recovery is already attached to this Circle profile.
            </Text>
          </View>
        )}

        <View style={styles.footerRow}>
          {sessionUser ? (
            <Pressable
              onPress={() => router.replace('/')}
              style={({ pressed }) => [
                styles.footerChip,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.footerChipText}>Open feed</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [
              styles.footerChip,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.footerChipText}>Settings</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 40,
  },
  navButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
    minWidth: 44,
    paddingHorizontal: 10,
  },
  navButtonText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  hero: {
    gap: 10,
    paddingTop: 8,
  },
  eyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.7,
  },
  description: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  statusCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 12,
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 14,
    padding: 20,
  },
  cardEyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 23,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  cardCopy: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },
  providerChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  providerChip: {
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  providerChipText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  passiveChip: {
    alignSelf: 'flex-start',
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  passiveChipText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  providerSection: {
    gap: 12,
    backgroundColor: colors.surface2,
    borderRadius: 24,
    padding: 16,
  },
  providerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  providerBadge: {
    alignItems: 'center',
    backgroundColor: colors.surface3,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  providerBadgeText: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  providerHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  providerName: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  providerHint: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  appleButton: {
    height: 52,
    width: '100%',
  },
  googleButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    height: 52,
    justifyContent: 'center',
    width: '100%',
  },
  googleButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '700',
  },
  providerUnavailable: {
    alignItems: 'center',
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  providerUnavailableText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  providerButtonDisabled: {
    opacity: 0.6,
  },
  form: {
    gap: 12,
  },
  input: {
    backgroundColor: colors.surface2,
    borderColor: colors.glassBorder,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    color: colors.textPrimary,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  formActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '500',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pendingText: {
    color: colors.textSecondary,
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
    lineHeight: 20,
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  footerChip: {
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surface1,
  },
  footerChipText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
});
