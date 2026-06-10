import { Tabs } from 'expo-router';

import { colors } from '@circle/design-tokens';

import { BottomNav } from '../../src/components/bottom-nav';

export default function TabsLayout() {
  return (
    <Tabs
      backBehavior="initialRoute"
      initialRouteName="index"
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: colors.background,
        },
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          position: 'absolute',
        },
      }}
      tabBar={(props) => (
        <BottomNav
          onTabNavigate={(route) => {
            const event = props.navigation.emit({
              canPreventDefault: true,
              target: route.key,
              type: 'tabPress',
            });

            if (!event.defaultPrevented) {
              props.navigation.navigate(route.name, route.params);
            }
          }}
          tabBarState={props.state}
        />
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="notifications" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
