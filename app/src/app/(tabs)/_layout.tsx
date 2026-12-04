import { Tabs } from 'expo-router/js-tabs';
import { TabBar } from '@/components/TabBar';

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="vendas" />
      <Tabs.Screen name="produtos" />
      <Tabs.Screen name="financeiro" />
      <Tabs.Screen name="conta" />
    </Tabs>
  );
}
