// Expo loads app config in Node; require keeps JSON loading friction-free here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const baseConfig = require('./app.json');
type AppVariant = 'development' | 'qa' | 'production';

const appVariant = resolveAppVariant(process.env.APP_VARIANT);
const apiBaseUrl =
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:3001';
const easProjectId =
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() ||
  process.env.EAS_BUILD_PROJECT_ID?.trim() ||
  null;
const disablePushNotifications =
  process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS === 'true';
const appleAuthenticationPlugin = 'expo-apple-authentication';
const googleSignInPlugin = '@react-native-google-signin/google-signin';
const googleIosUrlScheme =
  process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim() || '';
const notificationsPlugin = 'expo-notifications';
const basePlugins = baseConfig.expo.plugins ?? [];
const baseExtra = baseConfig.expo.extra ?? {};
const baseUpdates = baseConfig.expo.updates ?? {};
const baseAppName = baseConfig.expo.name ?? 'circle';
const baseScheme = baseConfig.expo.scheme ?? 'circle';
const baseBundleIdentifier =
  baseConfig.expo.ios?.bundleIdentifier ?? 'com.nmc.circle';
const baseAndroidPackage = baseConfig.expo.android?.package ?? 'com.nmc.circle';

assertRequiredReleaseConfig({
  appVariant,
  apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ?? '',
  easProjectId,
});

const plugins = buildPlugins();

export default {
  ...baseConfig,
  expo: {
    ...baseConfig.expo,
    name: resolveAppName(baseAppName, appVariant),
    runtimeVersion: {
      policy: 'fingerprint',
    },
    scheme: resolveScheme(baseScheme, appVariant),
    updates: {
      ...baseUpdates,
      ...(easProjectId
        ? {
            url: `https://u.expo.dev/${easProjectId}`,
          }
        : {}),
    },
    extra: {
      ...baseExtra,
      apiBaseUrl,
      appVariant,
      eas: {
        ...(baseExtra.eas ?? {}),
        ...(easProjectId ? { projectId: easProjectId } : {}),
      },
    },
    ios: {
      ...baseConfig.expo.ios,
      bundleIdentifier: resolveBundleIdentifier(
        baseBundleIdentifier,
        appVariant,
      ),
    },
    android: {
      ...baseConfig.expo.android,
      package: resolveAndroidPackage(baseAndroidPackage, appVariant),
    },
    plugins,
  },
};

function assertRequiredReleaseConfig(options: {
  appVariant: AppVariant;
  apiBaseUrl: string;
  easProjectId: string | null;
}) {
  if (options.appVariant === 'development') {
    return;
  }

  if (!options.apiBaseUrl) {
    throw new Error(
      `EXPO_PUBLIC_API_BASE_URL is required for the ${options.appVariant} app variant.`,
    );
  }

  if (!options.easProjectId) {
    throw new Error(
      `EXPO_PUBLIC_EAS_PROJECT_ID is required for the ${options.appVariant} app variant.`,
    );
  }
}

function resolveAppVariant(value: string | undefined): AppVariant {
  switch (value) {
    case 'development':
    case 'production':
    case 'qa':
      return value;
    case undefined:
    case '':
      if (process.env.CI === 'true') {
        throw new Error(
          'APP_VARIANT must be set to development, qa, or production in CI.',
        );
      }

      return 'development';
    default:
      throw new Error(
        `APP_VARIANT must be one of development, qa, or production. Received: ${value}.`,
      );
  }
}

function resolveScheme(baseScheme: string, variant: AppVariant) {
  switch (variant) {
    case 'development':
      return `${baseScheme}-dev`;
    default:
      return baseScheme;
  }
}

function resolveAppName(baseName: string, variant: AppVariant) {
  switch (variant) {
    case 'qa':
      return `${baseName} QA`;
    case 'production':
      return baseName;
    default:
      return `${baseName} Dev`;
  }
}

function resolveBundleIdentifier(
  baseBundleIdentifier: string,
  variant: AppVariant,
) {
  switch (variant) {
    case 'qa':
      return `${baseBundleIdentifier}.qa`;
    case 'production':
      return baseBundleIdentifier;
    default:
      return `${baseBundleIdentifier}.dev`;
  }
}

function resolveAndroidPackage(basePackage: string, variant: AppVariant) {
  switch (variant) {
    case 'qa':
      return `${basePackage}.qa`;
    case 'production':
      return basePackage;
    default:
      return `${basePackage}.dev`;
  }
}

function buildPlugins() {
  const filteredBasePlugins = disablePushNotifications
    ? basePlugins.filter(
        (plugin) => !matchesPlugin(plugin, notificationsPlugin),
      )
    : basePlugins;
  const requiredPlugins = [
    disablePushNotifications ? null : notificationsPlugin,
    appleAuthenticationPlugin,
    googleIosUrlScheme
      ? [googleSignInPlugin, { iosUrlScheme: googleIosUrlScheme }]
      : null,
  ].filter(Boolean);

  return requiredPlugins.reduce((plugins, plugin) => {
    if (!plugin) {
      return plugins;
    }

    const pluginName = Array.isArray(plugin) ? plugin[0] : plugin;

    if (plugins.some((entry) => matchesPlugin(entry, pluginName))) {
      return plugins;
    }

    return [...plugins, plugin];
  }, filteredBasePlugins);
}

function matchesPlugin(plugin: (typeof basePlugins)[number], name: string) {
  return typeof plugin === 'string'
    ? plugin === name
    : Array.isArray(plugin) && plugin[0] === name;
}
