// Expo loads app config in Node; require keeps JSON loading friction-free here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const baseConfig = require('./app.json');

const disablePushNotifications =
  process.env.EXPO_PUBLIC_DISABLE_PUSH_NOTIFICATIONS === 'true';

export default {
  ...baseConfig,
  expo: {
    ...baseConfig.expo,
    plugins: (baseConfig.expo.plugins ?? []).filter((plugin) => {
      if (typeof plugin === 'string') {
        return !(disablePushNotifications && plugin === 'expo-notifications');
      }

      return !(
        disablePushNotifications &&
        Array.isArray(plugin) &&
        plugin[0] === 'expo-notifications'
      );
    }),
  },
};
