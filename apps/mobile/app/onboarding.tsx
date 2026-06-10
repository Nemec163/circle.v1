import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, typography } from '@circle/design-tokens';

import { AppButton } from '../src/components/app-button';
import { onboardingSteps } from '../src/lib/onboarding-content';
import { sessionStorage } from '../src/lib/session-storage';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function OnboardingScreen() {
  const router = useRouter();
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const setOnboardingCompleted = useMobileShellStore(
    (state) => state.setOnboardingCompleted,
  );
  const [stepIndex, setStepIndex] = useState(0);
  const step = onboardingSteps[stepIndex];
  const isLastStep = stepIndex === onboardingSteps.length - 1;

  async function finish() {
    await sessionStorage.setOnboardingCompleted(true);
    setOnboardingCompleted(true);
    router.replace(sessionToken ? '/' : '/auth');
  }

  return (
    <SafeAreaView style={styles.safeArea} testID="screen.onboarding">
      <View style={styles.screen}>
        <View style={styles.dots}>
          {onboardingSteps.map((currentStep, index) => (
            <View
              key={currentStep.title}
              style={[
                styles.dot,
                index === stepIndex && styles.dotActive,
                index === stepIndex &&
                  currentStep.accent === 'recording' &&
                  styles.dotActiveRecording,
              ]}
            />
          ))}
        </View>

        <View style={styles.visualWrap}>
          <View
            style={[
              styles.visualOuterRing,
              step.accent === 'recording' && styles.visualOuterRingRecording,
            ]}
          />
          <View style={styles.visualMiddleRing} />
          <View style={styles.visualCore}>
            <Text style={styles.visualLabel}>
              {getOnboardingVisualLabel(step.visualKind)}
            </Text>
          </View>
        </View>

        <View style={styles.copy}>
          <Text
            style={[
              styles.eyebrow,
              step.accent === 'recording' && styles.eyebrowRecording,
            ]}
          >
            {step.eyebrow}
          </Text>
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>
        </View>

        <View style={styles.ctaWrap}>
          <AppButton
            label={step.cta}
            onPress={() => {
              if (isLastStep) {
                void finish();
                return;
              }

              setStepIndex((current) => current + 1);
            }}
            style={styles.primaryButton}
            testID="onboarding.primary-action"
            variant="primary"
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void finish()}
            style={styles.skipButton}
            testID="onboarding.skip"
          >
            <Text style={styles.skipButtonText}>Skip</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

function getOnboardingVisualLabel(
  visualKind: (typeof onboardingSteps)[number]['visualKind'],
) {
  switch (visualKind) {
    case 'record':
      return 'Rec';
    case 'status':
      return 'Status';
    default:
      return 'Feed';
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 32,
    justifyContent: 'space-between',
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surface3,
  },
  dotActive: {
    width: 20,
    backgroundColor: colors.textPrimary,
  },
  dotActiveRecording: {
    backgroundColor: colors.recording,
  },
  visualWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visualOuterRing: {
    position: 'absolute',
    width: 296,
    height: 296,
    borderRadius: 148,
    borderWidth: 1,
    borderColor: colors.surface3,
  },
  visualOuterRingRecording: {
    borderColor: colors.recording,
  },
  visualMiddleRing: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 1,
    borderColor: colors.surface2,
  },
  visualCore: {
    width: 188,
    height: 188,
    borderRadius: 94,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visualLabel: {
    ...typography.title2,
    color: colors.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  copy: {
    gap: 12,
    alignItems: 'flex-start',
  },
  eyebrow: {
    ...typography.footnote,
    color: colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  eyebrowRecording: {
    color: colors.recording,
  },
  title: {
    ...typography.largeTitle,
    color: colors.textPrimary,
    textAlign: 'left',
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
    marginBottom: 4,
    textAlign: 'left',
  },
  ctaWrap: {
    paddingTop: 22,
  },
  primaryButton: {
    minHeight: 56,
  },
  skipButton: {
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 12,
  },
  skipButtonText: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
});
