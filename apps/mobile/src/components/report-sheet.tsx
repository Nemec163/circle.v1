import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  colors,
  motion,
  shape,
  spacing,
  typography,
} from '@circle/design-tokens';

import { AppButton } from './app-button';
import { GlassSurface } from './glass-surface';
import {
  buildReportReasonOptions,
  limitReportDetailsInput,
  normalizeReportDetails,
  REPORT_DETAILS_MAX_LENGTH,
} from '../lib/report-flow';
import { Icon } from './mobile-chrome';

type ReportSheetProps = {
  onCancel: () => void;
  onSubmit: (body: { reason: string; details?: string }) => Promise<void>;
  reportReasons: string[];
  visible: boolean;
};

export function ReportSheet({
  onCancel,
  onSubmit,
  reportReasons,
  visible,
}: ReportSheetProps) {
  const reasonOptions = useMemo(
    () => buildReportReasonOptions(reportReasons),
    [reportReasons],
  );
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const insets = useSafeAreaInsets();
  const canSubmit =
    Boolean(selectedReason) && reasonOptions.length > 0 && !isSubmitting;

  const handleCancel = useCallback(() => {
    if (!isSubmitting) {
      onCancel();
    }
  }, [isSubmitting, onCancel]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    setSelectedReason(reasonOptions[0]?.value ?? null);
    setDetails('');
    setErrorMessage(null);
    setIsSubmitting(false);
  }, [reasonOptions, visible]);

  const updateDetails = useCallback((value: string) => {
    setDetails(limitReportDetailsInput(value));
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!selectedReason) {
      setErrorMessage('Choose a reason before sending your report.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      await onSubmit({
        reason: selectedReason,
        details: normalizeReportDetails(details),
      });
    } catch (error) {
      setErrorMessage(getReportErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }, [details, onSubmit, selectedReason]);

  return (
    <Modal
      animationType="slide"
      onRequestClose={handleCancel}
      transparent
      visible={visible}
    >
      <View style={styles.overlay}>
        <Pressable
          accessibilityLabel="Cancel report"
          accessibilityRole="button"
          onPress={handleCancel}
          style={styles.scrim}
          testID="report-sheet.scrim"
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetDock}
        >
          <GlassSurface
            shape={shape.radiusSheet}
            style={[
              styles.sheet,
              { paddingBottom: Math.max(28, insets.bottom + 16) },
            ]}
            testID="report-sheet"
          >
            <View style={styles.handle} />
            <View style={styles.headerRow}>
              <View style={styles.headerCopy}>
                <Text style={styles.title}>Report circle</Text>
                <Text style={styles.subtitle}>
                  Tell us what needs review. Reports are private.
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close report"
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={handleCancel}
                style={({ pressed }) => [
                  styles.closeButton,
                  pressed && styles.pressed,
                  isSubmitting && styles.disabled,
                ]}
                testID="report-sheet.close"
              >
                <Icon name="close" size={18} />
              </Pressable>
            </View>

            {reasonOptions.length > 0 ? (
              <View style={styles.reasonList}>
                {reasonOptions.map((option) => {
                  const selected = option.value === selectedReason;

                  return (
                    <Pressable
                      accessibilityLabel={`Report reason: ${option.label}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      key={option.value}
                      onPress={() => {
                        setSelectedReason(option.value);
                        setErrorMessage(null);
                      }}
                      style={({ pressed }) => [
                        styles.reasonRow,
                        selected && styles.reasonRowSelected,
                        pressed && styles.pressed,
                      ]}
                      testID={`report-sheet.reason-${option.value}`}
                    >
                      <Text
                        style={[
                          styles.reasonText,
                          selected && styles.reasonTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                      {selected ? <Icon name="check" size={17} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={styles.emptyText}>
                Reporting is temporarily unavailable.
              </Text>
            )}

            <View style={styles.detailsBlock}>
              <TextInput
                editable={!isSubmitting}
                maxLength={REPORT_DETAILS_MAX_LENGTH}
                multiline
                onChangeText={updateDetails}
                placeholder="Add details (optional)"
                placeholderTextColor={colors.textMuted}
                style={styles.detailsInput}
                testID="report-sheet.details"
                textAlignVertical="top"
                value={details}
              />
              <Text style={styles.counter}>
                {details.length}/{REPORT_DETAILS_MAX_LENGTH}
              </Text>
            </View>

            {errorMessage ? (
              <Text style={styles.errorText} testID="report-sheet.error">
                {errorMessage}
              </Text>
            ) : null}

            <View style={styles.footerRow}>
              <AppButton
                accessibilityLabel="Cancel report"
                disabled={isSubmitting}
                label="Cancel"
                onPress={handleCancel}
                size="compact"
                style={styles.footerButton}
                surface="solid"
                testID="report-sheet.cancel"
                variant="secondary"
              />
              <AppButton
                accessibilityLabel="Submit report"
                accessibilityState={{ disabled: !canSubmit }}
                disabled={!canSubmit}
                label={isSubmitting ? 'Sending' : 'Submit'}
                loading={isSubmitting}
                onPress={() => {
                  void handleSubmit();
                }}
                size="compact"
                style={styles.footerButton}
                testID="report-sheet.submit"
                variant="primary"
              />
            </View>
          </GlassSurface>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function getReportErrorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return 'Report could not be sent. Try again.';
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrimSoft,
  },
  sheetDock: {
    paddingHorizontal: 10,
    justifyContent: 'flex-end',
  },
  sheet: {
    gap: spacing.cardGap,
    maxHeight: '64%',
    paddingHorizontal: spacing.screenHorizontal,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    backgroundColor: colors.glassBorderStrong,
    borderRadius: shape.pillRadius,
    height: 4,
    marginBottom: 4,
    width: 38,
  },
  headerRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  headerCopy: {
    flex: 1,
    gap: 4,
  },
  title: {
    ...typography.title3,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  subtitle: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  closeButton: {
    alignItems: 'center',
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  reasonList: {
    gap: 8,
  },
  reasonRow: {
    alignItems: 'center',
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderRadius: shape.concentric(shape.radiusSheet, 16),
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 12,
  },
  reasonRowSelected: {
    backgroundColor: colors.surfaceOverlay,
    borderColor: colors.glassBorderStrong,
  },
  reasonText: {
    ...typography.footnote,
    color: colors.textSecondary,
    flex: 1,
    fontWeight: '600',
  },
  reasonTextSelected: {
    color: colors.textPrimary,
  },
  emptyText: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  detailsBlock: {
    gap: 6,
  },
  detailsInput: {
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderRadius: shape.concentric(shape.radiusSheet, 16),
    borderWidth: StyleSheet.hairlineWidth,
    color: colors.textPrimary,
    ...typography.footnote,
    minHeight: 88,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  counter: {
    ...typography.caption2,
    color: colors.textMuted,
    fontWeight: '600',
    textAlign: 'right',
  },
  errorText: {
    ...typography.footnote,
    color: colors.destructive,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  footerButton: {
    flex: 1,
  },
  disabled: {
    opacity: 0.48,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: motion.pressScale }],
  },
});
