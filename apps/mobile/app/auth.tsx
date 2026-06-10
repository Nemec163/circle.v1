import { useEffect, useMemo, useState } from 'react';

import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, motion, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../src/components/app-button';
import { TopNav } from '../src/components/mobile-chrome';
import { useClaimSession } from '../src/hooks/use-claim-session';
import {
  useEmailSessionAuth,
  type EmailSessionAuthMode,
} from '../src/hooks/use-email-session-auth';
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
  const googleAvailability = useMemo(
    () => getGoogleSessionClaimAvailability(Platform.OS),
    [],
  );
  const providerBusy = claimSession.isPending || emailSessionAuth.isPending;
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
  const showEmailAuthForm = !hasPasswordProvider;
  const canUseApple =
    Platform.OS === 'ios' && appleAvailabilityChecked && appleAvailable;

  function handleProvider(provider: 'apple' | 'google') {
    claimSession.mutate(provider, {
      onSuccess: () => {
        if (!sessionUser) {
          router.replace('/');
        }
      },
    });
  }

  function submitEmail() {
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
    );
  }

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
        title="circle"
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Text style={styles.title}>
            {sessionUser ? 'Sign-in methods' : 'Sign in'}
          </Text>
        </View>

        <View style={styles.methodStack}>
          <AppButton
            disabled={!googleAvailability.available || providerBusy}
            label={
              googleAvailability.available ? 'Google' : 'Google unavailable'
            }
            onPress={() => handleProvider('google')}
            style={styles.methodButton}
            surface="solid"
            testID="auth.google"
            variant="secondary"
          >
            <Text style={styles.methodMark}>G</Text>
          </AppButton>

          <AppButton
            disabled={!canUseApple || providerBusy}
            label={
              appleAvailabilityChecked
                ? canUseApple
                  ? 'Apple'
                  : 'Apple unavailable'
                : 'Checking Apple'
            }
            onPress={() => handleProvider('apple')}
            style={[
              styles.methodButton,
              !appleAvailabilityChecked && styles.methodButtonChecking,
            ]}
            surface="solid"
            variant="secondary"
          >
            <Text style={styles.methodMark}>A</Text>
          </AppButton>
        </View>

        {claimSession.isPending ? (
          <View style={styles.pendingRow}>
            <ActivityIndicator color={colors.textPrimary} />
            <Text style={styles.pendingText}>Opening provider</Text>
          </View>
        ) : null}
        {mutationError ? (
          <Text style={styles.errorText}>{mutationError}</Text>
        ) : null}

        {showEmailAuthForm ? (
          <View style={styles.emailPanel}>
            {!sessionUser ? (
              <View style={styles.segmented}>
                <Pressable
                  accessibilityRole="button"
                  disabled={emailSessionAuth.isPending}
                  onPress={() => setEmailMode('register')}
                  style={[
                    styles.segment,
                    emailMode === 'register' && styles.segmentActive,
                  ]}
                  testID="auth.email-mode-register"
                >
                  <Text
                    style={[
                      styles.segmentText,
                      emailMode === 'register' && styles.segmentTextActive,
                    ]}
                  >
                    Register
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={emailSessionAuth.isPending}
                  onPress={() => setEmailMode('login')}
                  style={[
                    styles.segment,
                    emailMode === 'login' && styles.segmentActive,
                  ]}
                  testID="auth.email-mode-toggle"
                >
                  <Text
                    style={[
                      styles.segmentText,
                      emailMode === 'login' && styles.segmentTextActive,
                    ]}
                  >
                    Login
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {emailMode === 'register' || sessionUser ? (
              <TextInput
                autoCapitalize="words"
                autoCorrect={false}
                editable={!emailSessionAuth.isPending}
                onChangeText={setDisplayName}
                placeholder="Name"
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

            <AppButton
              disabled={emailSessionAuth.isPending}
              label={
                sessionUser
                  ? 'Add email'
                  : emailMode === 'register'
                    ? 'Create account'
                    : 'Sign in'
              }
              loading={emailSessionAuth.isPending}
              onPress={submitEmail}
              style={styles.primaryButton}
              testID="auth.email-submit"
              variant="primary"
            />

            {emailSessionAuth.isPending ? (
              <View style={styles.pendingRow}>
                <ActivityIndicator color={colors.textPrimary} />
                <Text style={styles.pendingText}>Working</Text>
              </View>
            ) : null}

            {emailAuthError ? (
              <Text style={styles.errorText}>{emailAuthError}</Text>
            ) : null}
          </View>
        ) : (
          <AppButton
            label="Continue"
            onPress={() => router.replace('/')}
            style={styles.primaryButton}
            variant="primary"
          />
        )}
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
    gap: 18,
    paddingHorizontal: 22,
    paddingTop: 34,
    paddingBottom: 40,
  },
  hero: {
    paddingTop: 18,
    paddingBottom: 6,
  },
  title: {
    ...typography.largeTitle,
    color: colors.textPrimary,
  },
  navButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
    minWidth: 44,
    paddingHorizontal: 10,
  },
  navButtonText: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  methodStack: {
    gap: 10,
  },
  methodButton: {
    minHeight: 58,
    width: '100%',
  },
  methodButtonChecking: {
    opacity: 0.68,
  },
  methodMark: {
    ...typography.headline,
    color: colors.textPrimary,
    width: 18,
  },
  emailPanel: {
    gap: 12,
    paddingTop: 4,
  },
  segmented: {
    backgroundColor: colors.surface1,
    borderRadius: shape.buttonRadius,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  segment: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    flex: 1,
    minHeight: 42,
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: colors.textPrimary,
  },
  segmentText: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.background,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    color: colors.textPrimary,
    minHeight: 56,
    paddingHorizontal: 18,
  },
  primaryButton: {
    minHeight: 58,
  },
  pendingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 4,
  },
  pendingText: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  errorText: {
    ...typography.footnote,
    color: colors.destructive,
    paddingHorizontal: 4,
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: motion.pressScale }],
  },
});
