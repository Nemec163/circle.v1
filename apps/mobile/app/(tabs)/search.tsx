import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, motion, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../../src/components/app-button';
import { AppHeader } from '../../src/components/app-header';
import { getBottomNavContentInset } from '../../src/components/bottom-nav';
import { Icon } from '../../src/components/mobile-chrome';
import { useUploadsList } from '../../src/hooks/use-uploads-list';
import { buildLocalSearchResults } from '../../src/lib/search-screen-data';
import { useMobileShellStore } from '../../src/store/mobile-shell-store';

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const feedItems = useMobileShellStore((state) => state.feedSnapshot);
  const uploadsQuery = useUploadsList(Boolean(sessionToken));
  const results = buildLocalSearchResults({
    feedItems,
    query,
    uploadItems: uploadsQuery.data?.items ?? [],
  });
  const normalizedQuery = normalizeSearchQuery(query);
  const isLoading = uploadsQuery.isLoading;
  const hasError = !uploadsQuery.data && uploadsQuery.isError;
  const hasNoMatches =
    Boolean(normalizedQuery) &&
    !isLoading &&
    !hasError &&
    results.circles.length === 0;

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.screen}
      testID="screen.search"
    >
      <AppHeader mode="large" title="Search" />
      <View style={styles.searchChrome}>
        <View style={styles.searchField}>
          <Icon color={colors.textSecondary} name="search" size={18} />
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setQuery}
            placeholder="Search your uploads"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
            testID="search.input"
            value={query}
          />
          {query ? (
            <Pressable
              accessibilityLabel="Clear search"
              accessibilityRole="button"
              onPress={() => setQuery('')}
              style={({ pressed }) => [
                styles.clearButton,
                pressed && styles.buttonPressed,
              ]}
              testID="search.clear"
            >
              <Icon color={colors.textSecondary} name="close" size={18} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {hasError ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Search unavailable</Text>
            <Text style={styles.messageBody}>Try again in a moment.</Text>
            <AppButton
              label="Try again"
              onPress={() => void uploadsQuery.refetch()}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : null}

        {isLoading && results.circles.length === 0 ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Loading…</Text>
          </View>
        ) : null}

        {!normalizedQuery &&
        !isLoading &&
        !hasError &&
        results.circles.length === 0 ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Find your circles</Text>
            <Text style={styles.messageBody}>Search by caption or status.</Text>
            <AppButton
              label="View uploads"
              onPress={() => router.push('/profile/uploads')}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : null}

        {results.circles.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Results</Text>
            <View style={styles.listGroup}>
              {results.circles.map((circle) => (
                <Pressable
                  accessibilityLabel={`${circle.actionLabel} ${circle.title}`}
                  accessibilityRole="button"
                  key={`${circle.source}-${circle.id}`}
                  onPress={() => router.push(circle.href)}
                  style={({ pressed }) => [
                    styles.resultRow,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <View style={styles.resultIcon}>
                    <Icon
                      color={colors.textPrimary}
                      name={circle.source === 'feed' ? 'video' : 'schedule'}
                      size={20}
                    />
                  </View>
                  <View style={styles.resultMain}>
                    <Text style={styles.resultBadge}>{circle.badge}</Text>
                    <Text numberOfLines={1} style={styles.resultTitle}>
                      {circle.title}
                    </Text>
                    <Text numberOfLines={2} style={styles.resultSubtitle}>
                      {circle.subtitle}
                    </Text>
                  </View>
                  <Icon
                    color={colors.textTertiary}
                    name="chevron_right"
                    size={18}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {hasNoMatches ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>No matches</Text>
            <Text style={styles.messageBody}>Try a different word.</Text>
            <AppButton
              label="Clear search"
              onPress={() => setQuery('')}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function normalizeSearchQuery(value: string) {
  return value.trim().toLowerCase();
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  searchChrome: {
    paddingBottom: 14,
    paddingHorizontal: 20,
    paddingTop: 0,
  },
  searchField: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  input: {
    ...typography.body,
    flex: 1,
    color: colors.textPrimary,
    paddingVertical: 12,
  },
  clearButton: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  content: {
    gap: 18,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  section: {
    gap: 12,
  },
  sectionLabel: {
    ...typography.footnote,
    color: colors.textSecondary,
    paddingHorizontal: 4,
  },
  listGroup: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  resultIcon: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  resultMain: {
    flex: 1,
    gap: 3,
  },
  resultBadge: {
    ...typography.caption2,
    color: colors.textSecondary,
    letterSpacing: 0.8,
  },
  resultTitle: {
    ...typography.body,
    color: colors.textPrimary,
  },
  resultSubtitle: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  messageCard: {
    gap: 10,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingVertical: 22,
  },
  messageTitle: {
    ...typography.title3,
    color: colors.textPrimary,
  },
  messageBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  stateButton: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: motion.pressScale }],
  },
});
