export const designTokens = {
  source: 'mobile_2026/tokens.css',
  color: {
    background: '#09090B',
    surface1: '#121215',
    surface2: '#1A1A1E',
    surface3: '#232328',
    surfaceOverlay: 'rgba(255, 255, 255, 0.04)',
    primaryText: '#FAFAF7',
    secondaryText: '#9898A1',
    mutedText: '#555558',
    textPrimary: '#FAFAF7',
    textSecondary: '#9898A1',
    textMuted: '#555558',
    destructive: '#FF6B6B',
    recording: '#FF3B30',
    glassNav: 'rgba(14, 14, 16, 0.72)',
    glassSheet: 'rgba(18, 18, 21, 0.82)',
    glassChip: 'rgba(255, 255, 255, 0.08)',
    glassBorder: 'rgba(255, 255, 255, 0.08)',
    glassBorderStrong: 'rgba(255, 255, 255, 0.14)',
    backdropScrim: 'rgba(9, 9, 11, 0.74)',
    backdropDeepScrim: 'rgba(9, 9, 11, 0.92)',
    glow: 'rgba(250, 250, 247, 0.06)',
    ai1: '#C9B8FF',
    ai2: '#A0E8D9',
    ai3: '#FFD9B0',
  },
  shape: {
    iconButton: 36,
    cardRadius: 16,
    compactRadius: 10,
    pillRadius: 999,
    buttonRadius: 20,
    circleRadius: 9999,
    topNavHeight: 52,
    tabBarHeight: 84,
    tabBarActionSize: 52,
    mediaFrameMax: 360,
  },
  typography: {
    family: 'System',
    displaySize: 40,
    titleSize: 28,
    headlineSize: 20,
    bodySize: 15,
    captionSize: 11,
  },
  spacing: {
    screenHorizontal: 24,
    navHorizontal: 20,
    sectionGap: 16,
    cardGap: 12,
  },
  motion: {
    pressScale: 0.96,
  },
  navigation: {
    tabCount: 5,
    feedTab: 'feed',
    searchTab: 'search',
    recordTab: 'record',
    notificationsTab: 'notifications',
    profileTab: 'profile',
  },
} as const;

export const colors = designTokens.color;
export const shape = designTokens.shape;
export const typography = designTokens.typography;
export const spacing = designTokens.spacing;
export const motion = designTokens.motion;
export const navigation = designTokens.navigation;
