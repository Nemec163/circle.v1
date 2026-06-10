import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Image,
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

import { colors, shape, typography } from '@circle/design-tokens';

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
              onPress={() => setQuery('')}
              style={({ pressed }) => [
                styles.clearButton,
                pressed && styles.buttonPressed,
              ]}
              testID="search.clear"
            >
              <Text style={styles.clearButtonText}>x</Text>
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
          </View>
        ) : null}

        {results.circles.map((circle) => (
          <Pressable
            key={`${circle.source}-${circle.id}`}
            onPress={() => router.push(circle.href)}
            style={({ pressed }) => [
              styles.resultRow,
              pressed && styles.buttonPressed,
            ]}
          >
            <View style={styles.resultThumb}>
              {circle.imageUrl ? (
                <Image
                  source={{ uri: circle.imageUrl }}
                  style={styles.resultImage}
                />
              ) : (
                <View style={styles.resultFallback}>
                  <Text style={styles.resultFallbackText}>
                    {circle.badge.slice(0, 1)}
                  </Text>
                </View>
              )}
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
            <View style={styles.resultAction}>
              <Text style={styles.resultActionText}>{circle.actionLabel}</Text>
            </View>
          </Pressable>
        ))}

        {hasNoMatches ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>No matches</Text>
            <Text style={styles.messageBody}>Try a different word.</Text>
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
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  searchGlyph: {
    ...typography.subheadline,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  input: {
    ...typography.subheadline,
    flex: 1,
    color: colors.textPrimary,
    paddingVertical: 12,
  },
  clearButton: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  clearButtonText: {
    ...typography.caption1,
    color: colors.textPrimary,
    fontWeight: '600',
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
    ...typography.caption1,
    color: colors.textSecondary,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  chip: {
    borderRadius: shape.pillRadius,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chipText: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 0,
    backgroundColor: 'transparent',
    paddingVertical: 12,
  },
  resultThumb: {
    alignItems: 'center',
    borderRadius: 22,
    justifyContent: 'center',
    overflow: 'hidden',
    height: 44,
    width: 44,
    backgroundColor: colors.surface2,
  },
  resultImage: {
    height: '100%',
    width: '100%',
  },
  resultFallback: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surface3,
    justifyContent: 'center',
  },
  resultFallbackText: {
    ...typography.headline,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  resultMain: {
    flex: 1,
    gap: 3,
  },
  resultBadge: {
    ...typography.caption2,
    color: colors.textSecondary,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  stateAction: {
    alignItems: 'center',
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderRadius: shape.pillRadius,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 32,
    minWidth: 64,
    paddingHorizontal: 14,
  },
  stateActionText: {
    ...typography.footnote,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  resultTitle: {
    ...typography.subheadline,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  resultSubtitle: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  resultAction: {
    borderRadius: shape.buttonRadius,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 8,
  },
  resultActionText: {
    ...typography.caption1,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  messageCard: {
    gap: 10,
    backgroundColor: 'transparent',
    paddingVertical: 22,
  },
  messageTitle: {
    ...typography.title3,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  messageBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
});
