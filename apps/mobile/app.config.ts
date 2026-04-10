// Expo loads app config in Node; require keeps JSON loading friction-free here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const baseConfig = require('./app.json');

const disablePushNotifications =
  process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS === 'true';
const notificationsPlugin = 'expo-notifications';
const basePlugins = baseConfig.expo.plugins ?? [];

const plugins = disablePushNotifications
  ? basePlugins.filter((plugin) => {
      if (typeof plugin === 'string') {
        return plugin !== notificationsPlugin;
      }

      return !(Array.isArray(plugin) && plugin[0] === notificationsPlugin);
    })
  : basePlugins.some((plugin) =>
        typeof plugin === 'string'
          ? plugin === notificationsPlugin
          : Array.isArray(plugin) && plugin[0] === notificationsPlugin,
      )
    ? basePlugins
    : [...basePlugins, notificationsPlugin];

export default {
  ...baseConfig,
  expo: {
    ...baseConfig.expo,
    plugins,
  },
};
