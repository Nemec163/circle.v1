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
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { BottomNav } from '../src/components/bottom-nav';
import { Icon } from '../src/components/mobile-chrome';
import { useUploadsList } from '../src/hooks/use-uploads-list';
import {
  buildLocalSearchResults,
  localSearchPromptChips,
} from '../src/lib/search-screen-data';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

const uploadStateRows = [
  {
    actionLabel: 'Open',
    href: '/uploads',
    icon: 'check_circle',
    subtitle: 'Your circle is live in the feed',
    title: 'Published',
  },
  {
    actionLabel: 'Open',
    href: '/uploads',
    icon: 'hourglass_empty',
    subtitle: 'Visible to you while review finishes',
    title: 'Under review',
  },
  {
    actionLabel: 'Open',
    href: '/uploads',
    icon: 'cameraswitch',
    subtitle: 'Saved draft can be sent again',
    title: 'Needs retry',
  },
] as const;

export default function SearchScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const feedItems = useMobileShellStore((state) => state.feedSnapshot);
  const uploadsQuery = useUploadsList(Boolean(sessionToken));
  const results = buildLocalSearchResults({
    feedItems,
    query,
    uploadItems: uploadsQuery.data?.items ?? [],
  });
  const isLoading = uploadsQuery.isLoading;
  const hasError = !uploadsQuery.data && uploadsQuery.isError;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={styles.screen}
      testID="screen.search"
    >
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
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Local prompts</Text>
          <View style={styles.chipRow}>
            {localSearchPromptChips.map((chip) => (
              <Pressable
                key={chip}
                onPress={() => setQuery(chip)}
                style={({ pressed }) => [
                  styles.chip,
                  pressed && styles.buttonPressed,
                ]}
                testID={`search.prompt.${chip.toLowerCase().replaceAll(' ', '-')}`}
              >
                <Text style={styles.chipText}>{chip}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Upload states</Text>
          {uploadStateRows.map((item) => (
            <Pressable
              key={item.title}
              onPress={() => router.push(item.href)}
              style={({ pressed }) => [
                styles.resultRow,
                pressed && styles.buttonPressed,
              ]}
              testID={`search.upload-state.${item.title.toLowerCase().replaceAll(' ', '-')}`}
            >
              <View style={styles.resultThumb}>
                <View style={styles.resultFallback}>
                  <Icon
                    color={colors.textSecondary}
                    name={item.icon}
                    size={22}
                  />
                </View>
              </View>
              <View style={styles.resultMain}>
                <Text numberOfLines={1} style={styles.resultTitle}>
                  {item.title}
                </Text>
                <Text numberOfLines={2} style={styles.resultSubtitle}>
                  {item.subtitle}
                </Text>
              </View>
              <View style={styles.stateAction}>
                <Text style={styles.stateActionText}>{item.actionLabel}</Text>
              </View>
            </Pressable>
          ))}

          {hasError ? (
            <View style={styles.messageCard}>
              <Text style={styles.messageTitle}>Search is unavailable</Text>
              <Text style={styles.messageBody}>
                Local upload data could not be loaded right now.
              </Text>
            </View>
          ) : null}

          {isLoading && results.circles.length === 0 ? (
            <View style={styles.messageCard}>
              <Text style={styles.messageTitle}>Preparing local search</Text>
              <Text style={styles.messageBody}>
                Loading this session&apos;s upload history.
              </Text>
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
                <Text style={styles.resultActionText}>
                  {circle.actionLabel}
                </Text>
              </View>
            </Pressable>
          ))}

          {!isLoading && !hasError && results.circles.length === 0 ? (
            <View style={[styles.messageCard, styles.hiddenMessage]}>
              <Text style={styles.messageTitle}>No local matches</Text>
              <Text style={styles.messageBody}>
                Try a feed caption, creator, or upload state like
                &quot;published&quot;, &quot;under review&quot;, or
                &quot;rejected&quot;.
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.scopeCard}>
          <Text style={styles.sectionLabel}>Scope</Text>
          <Text style={styles.scopeTitle}>Local only</Text>
          <Text style={styles.scopeBody}>
            Search uses the current feed queue plus this session&apos;s upload
            history until a real backend search exists. It does not imply people
            search, ranking, or global lookup.
          </Text>
        </View>
      </ScrollView>

      <BottomNav />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  searchChrome: {
    backgroundColor: colors.glassNav,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 14,
    paddingHorizontal: 16,
    paddingTop: 8,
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
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '700',
  },
  input: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    paddingVertical: 12,
  },
  clearButton: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  clearButtonText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    gap: 18,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: shape.tabBarHeight + 28,
  },
  section: {
    gap: 12,
  },
  sectionLabel: {
    color: colors.textSecondary,
    fontSize: 12,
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
    color: colors.textPrimary,
    fontSize: 13,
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
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '700',
  },
  resultMain: {
    flex: 1,
    gap: 3,
  },
  resultBadge: {
    color: colors.textSecondary,
    fontSize: 11,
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
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  resultTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  resultSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  resultAction: {
    borderRadius: shape.buttonRadius,
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 8,
  },
  resultActionText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  messageCard: {
    gap: 10,
    backgroundColor: 'transparent',
    paddingVertical: 22,
  },
  hiddenMessage: {
    display: 'none',
  },
  messageTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  messageBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  scopeCard: {
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'transparent',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  scopeTitle: {
    color: colors.textPrimary,
    fontSize: 23,
    fontWeight: '600',
    textAlign: 'center',
  },
  scopeBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
});
