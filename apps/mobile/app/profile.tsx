import { useEffect, useState } from 'react';
import { Link } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { GoogleSigninButton } from '@react-native-google-signin/google-signin';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { useClaimSession } from '../src/hooks/use-claim-session';
import {
  useEmailSessionAuth,
  type EmailSessionAuthMode,
} from '../src/hooks/use-email-session-auth';
import {
  isAppleSessionClaimAvailable,
  SessionClaimCancelledError,
} from '../src/lib/session-claim';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function ProfileScreen() {
  const currentSession = useMobileShellStore((state) => state.currentSession);
  const claimSession = useClaimSession();
  const emailSessionAuth = useEmailSessionAuth();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [emailMode, setEmailMode] = useState<EmailSessionAuthMode>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    let mounted = true;

    void isAppleSessionClaimAvailable().then((available) => {
      if (mounted) {
        setAppleAvailable(available);
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  const sessionUser = currentSession?.user ?? null;
  const hasPasswordProvider =
    sessionUser?.authProviders.includes('password') ?? false;
  const profileMark =
    sessionUser?.displayName.trim().charAt(0).toUpperCase() || '◉';
  const showDeviceOnlyHint = Platform.OS === 'web';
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
  const showEmailAuthForm = !hasPasswordProvider;
  const emailTitle = sessionUser
    ? 'Add email sign-in'
    : emailMode === 'register'
      ? 'Create account with email'
      : 'Sign in with email';
  const emailCopy = sessionUser
    ? 'Add a password-backed email sign-in to this Circle profile so you can recover it without Apple or Google.'
    : emailMode === 'register'
      ? 'Create a durable Circle sign-in on top of the current anonymous session.'
      : 'Sign into an existing Circle profile from this anonymous session.';
  const emailActionLabel = sessionUser
    ? 'Add email sign-in'
    : emailMode === 'register'
      ? 'Create account'
      : 'Sign in';

  return (
    <ScreenShell
      eyebrow="Profile"
      title={sessionUser ? sessionUser.displayName : 'Your circles'}
      description={
        sessionUser
          ? 'Your uploads and notifications now follow your Circle identity across devices.'
          : 'You can keep watching anonymously. Claim this session with Apple or Google when you want uploads and notifications to follow you across devices.'
      }
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{profileMark}</Text>
      </View>

      {sessionUser ? (
        <View style={styles.identityCard}>
          <Text style={styles.identityLabel}>Connected sign-ins</Text>
          <View style={styles.providerRow}>
            {sessionUser.authProviders.map((provider) => (
              <View key={provider} style={styles.providerChip}>
                <Text style={styles.providerChipText}>
                  {getProviderLabel(provider)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.identityCard}>
          <Text style={styles.identityLabel}>Claim this session</Text>
          <Text style={styles.identityCopy}>
            The feed still works anonymously. Claim only when you want durable
            ownership for uploads, notifications, and future recovery.
          </Text>
        </View>
      )}

      {!sessionUser ? (
        <View style={styles.authActions}>
          {showDeviceOnlyHint ? (
            <Text style={styles.helperText}>
              Apple and Google sign-in are available in iOS and Android device
              builds.
            </Text>
          ) : null}

          {!showDeviceOnlyHint ? (
            <GoogleSigninButton
              color={GoogleSigninButton.Color.Dark}
              disabled={claimSession.isPending || emailSessionAuth.isPending}
              onPress={() => claimSession.mutate('google')}
              size={GoogleSigninButton.Size.Wide}
              style={styles.googleButton}
            />
          ) : null}

          {!showDeviceOnlyHint && appleAvailable ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonStyle={
                AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              }
              buttonType={
                AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
              }
              cornerRadius={shape.buttonRadius}
              onPress={() => {
                if (!claimSession.isPending && !emailSessionAuth.isPending) {
                  claimSession.mutate('apple');
                }
              }}
              style={[
                styles.appleButton,
                (claimSession.isPending || emailSessionAuth.isPending) &&
                  styles.actionButtonDisabled,
              ]}
            />
          ) : null}

          {claimSession.isPending ? (
            <View style={styles.pendingRow}>
              <ActivityIndicator color={colors.textPrimary} />
              <Text style={styles.helperText}>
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
      ) : null}

      {showEmailAuthForm ? (
        <View style={styles.identityCard}>
          <Text style={styles.identityLabel}>{emailTitle}</Text>
          <Text style={styles.identityCopy}>{emailCopy}</Text>

          <View style={styles.emailForm}>
            {emailMode === 'register' || sessionUser ? (
              <TextInput
                autoCapitalize="words"
                autoCorrect={false}
                editable={!emailSessionAuth.isPending}
                onChangeText={setDisplayName}
                placeholder="Display name"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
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
              value={password}
            />

            <View style={styles.emailActionRow}>
              {!sessionUser ? (
                <Pressable
                  disabled={emailSessionAuth.isPending}
                  onPress={() =>
                    setEmailMode((currentMode) =>
                      currentMode === 'register' ? 'login' : 'register',
                    )
                  }
                  style={[
                    styles.secondaryActionButton,
                    emailSessionAuth.isPending && styles.actionButtonDisabled,
                  ]}
                >
                  <Text style={styles.secondaryActionButtonText}>
                    {emailMode === 'register'
                      ? 'Use existing account'
                      : 'Create new account'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                disabled={emailSessionAuth.isPending}
                onPress={() =>
                  emailSessionAuth.mutate({
                    displayName: displayName.trim() || undefined,
                    email,
                    mode: sessionUser ? 'register' : emailMode,
                    password,
                  })
                }
                style={[
                  styles.primaryActionButton,
                  emailSessionAuth.isPending && styles.actionButtonDisabled,
                ]}
              >
                <Text style={styles.primaryActionButtonText}>
                  {emailActionLabel}
                </Text>
              </Pressable>
            </View>

            {emailSessionAuth.isPending ? (
              <View style={styles.pendingRow}>
                <ActivityIndicator color={colors.textPrimary} />
                <Text style={styles.helperText}>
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
      ) : null}

      <View style={styles.actions}>
        <Link href="/uploads" style={styles.linkChip}>
          Upload history
        </Link>
        <Link href="/settings" style={styles.linkChip}>
          Settings
        </Link>
        <Link href="/notifications" style={styles.linkChip}>
          Notifications
        </Link>
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  appleButton: {
    height: 52,
    width: '100%',
  },
  actionButtonDisabled: {
    opacity: 0.6,
  },
  authActions: {
    gap: 12,
  },
  avatar: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.surface1,
    borderRadius: 64,
    height: 128,
    justifyContent: 'center',
    width: 128,
  },
  avatarText: {
    color: colors.textPrimary,
    fontSize: 40,
    fontWeight: '600',
  },
  errorText: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  emailActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  emailForm: {
    gap: 12,
  },
  googleButton: {
    alignSelf: 'stretch',
    height: 52,
    width: '100%',
  },
  helperText: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  identityCard: {
    backgroundColor: colors.surface1,
    borderRadius: 16,
    gap: 8,
    padding: 18,
  },
  identityCopy: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  identityLabel: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    color: colors.textPrimary,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  linkChip: {
    backgroundColor: colors.surface1,
    borderRadius: shape.buttonRadius,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  pendingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  primaryActionButton: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  primaryActionButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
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
  providerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  secondaryActionButton: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  secondaryActionButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
});

function getProviderLabel(provider: string) {
  switch (provider) {
    case 'apple':
      return 'Apple';
    case 'google':
      return 'Google';
    case 'password':
      return 'Email';
    default:
      return provider;
  }
}
