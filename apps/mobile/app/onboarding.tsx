import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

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
        <View style={styles.topRow}>
          <Pressable
            disabled
            style={[styles.secondaryButton, styles.hiddenButton]}
          >
            <Text style={styles.secondaryButtonText}>Back</Text>
          </Pressable>
          <View style={styles.secondaryButtonPlaceholder} />
        </View>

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
          <Pressable
            onPress={() => {
              if (isLastStep) {
                void finish();
                return;
              }

              setStepIndex((current) => current + 1);
            }}
            style={[
              styles.primaryButton,
              step.accent === 'recording' && styles.primaryButtonRecording,
            ]}
            testID="onboarding.primary-action"
          >
            <Text style={styles.primaryButtonText}>{step.cta}</Text>
          </Pressable>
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
  secondaryButton: {
    minWidth: 72,
    borderRadius: shape.buttonRadius,
    borderWidth: 1,
    borderColor: colors.surface3,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButtonPlaceholder: {
    width: 72,
  },
  hiddenButton: {
    opacity: 0,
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
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  copy: {
    gap: 12,
    alignItems: 'flex-start',
  },
  eyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  eyebrowRecording: {
    color: colors.recording,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 34,
    fontWeight: '600',
    textAlign: 'left',
  },
  body: {
    color: colors.textSecondary,
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 4,
    textAlign: 'left',
  },
  ctaWrap: {
    paddingTop: 22,
  },
  primaryButton: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    paddingHorizontal: 24,
  },
  primaryButtonRecording: {
    backgroundColor: colors.recording,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 16,
    fontWeight: '700',
  },
  skipButton: {
    alignItems: 'center',
    marginTop: 8,
    paddingVertical: 12,
  },
  skipButtonText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
});
