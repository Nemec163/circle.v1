export const designTokens = {
  source: 'docs/design/stitch/system/circle-monochrome.tokens.json',
  color: {
    background: '#0C0C0E',
    surface1: '#151518',
    surface2: '#1C1C20',
    surface3: '#242428',
    primaryText: '#FFFFFF',
    secondaryText: '#8E8E93',
    mutedText: '#555558',
    textPrimary: '#FFFFFF',
    textSecondary: '#8E8E93',
    textMuted: '#555558',
    destructive: '#FF6B6B',
    recording: '#FF3B30',
  },
  shape: {
    cardRadius: 16,
    pillRadius: 999,
    buttonRadius: 999,
    circleRadius: 9999,
    tabBarHeight: 80,
  },
  typography: {
    family: 'Inter',
  },
  navigation: {
    tabCount: 3,
    homeTab: 'home',
    recordTab: 'record',
    profileTab: 'profile',
  },
} as const;

export const colors = designTokens.color;
export const shape = designTokens.shape;
export const typography = designTokens.typography;
export const navigation = designTokens.navigation;
