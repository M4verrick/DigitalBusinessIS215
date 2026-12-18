import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { Platform, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth';
import type { HomeStack, StyleStack, Tabs } from './src/navigation';
import BookScreen from './src/screens/BookScreen';
import HomeScreen from './src/screens/HomeScreen';
import LoginScreen from './src/screens/LoginScreen';
import MeScreen from './src/screens/MeScreen';
import OutletScreen from './src/screens/OutletScreen';
import PricesScreen from './src/screens/PricesScreen';
import QueueScreen from './src/screens/QueueScreen';
import StaffScreen from './src/screens/StaffScreen';
import StylistScreen from './src/screens/StylistScreen';
import TryOnScreen from './src/screens/TryOnScreen';
import { colors, WIDE } from './src/theme';
import { Loading } from './src/ui';

// Web: a visible ring for keyboard focus on every control, and no motion for people who ask for less.
if (Platform.OS === 'web') {
  const style = document.createElement('style');
  style.textContent = `
    [role=button]:focus-visible, [role=radio]:focus-visible, [role=link]:focus-visible, [role=tab]:focus-visible, input:focus-visible {
      outline: 2px solid ${colors.plum} !important; outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;
  document.head.append(style);
}

const Tab = createBottomTabNavigator<Tabs>();
const Home = createNativeStackNavigator<HomeStack>();
const Style = createNativeStackNavigator<StyleStack>();

const stackOptions = {
  headerStyle: { backgroundColor: colors.porcelain },
  headerShadowVisible: false,
  headerTintColor: colors.ink,
  contentStyle: { backgroundColor: colors.porcelain },
};

function HomeTab() {
  return (
    <Home.Navigator screenOptions={stackOptions}>
      <Home.Screen name="Home" component={HomeScreen} options={{ headerShown: false, title: 'Home' }} />
      <Home.Screen name="Outlet" component={OutletScreen} options={{ title: 'Outlet' }} />
      <Home.Screen name="Prices" component={PricesScreen} options={{ title: 'Price list' }} />
    </Home.Navigator>
  );
}

function StyleTab() {
  return (
    <Style.Navigator screenOptions={stackOptions}>
      <Style.Screen name="Stylist" component={StylistScreen} options={{ headerShown: false, title: 'Style finder' }} />
      <Style.Screen name="TryOn" component={TryOnScreen} options={{ title: 'Colour preview' }} />
    </Style.Navigator>
  );
}

const icons: Record<keyof Tabs, keyof typeof Ionicons.glyphMap> = {
  HomeTab: 'home-outline',
  Book: 'calendar-outline',
  Queue: 'people-outline',
  StyleTab: 'color-palette-outline',
  Me: 'person-circle-outline',
  Today: 'clipboard-outline',
};

function Main() {
  const { user, ready } = useAuth();
  const { width } = useWindowDimensions();
  if (!ready) return <Loading label="Opening Mirrorline" />;
  if (!user) return <LoginScreen />;

  const wide = width >= WIDE;
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarActiveTintColor: colors.plum,
        tabBarInactiveTintColor: colors.inkSoft,
        tabBarStyle: wide ? { backgroundColor: colors.surface, borderColor: colors.line, width: 232, minWidth: 232 } : { backgroundColor: colors.surface, borderColor: colors.line },
        tabBarLabelStyle: { fontWeight: '600' },
        tabBarIcon: ({ color, size }) => <Ionicons name={icons[route.name]} color={color} size={size} />,
      })}
    >
      {user.role === 'staff' ? (
        <Tab.Screen name="Today" component={StaffScreen} options={{ title: 'Today' }} />
      ) : (
        <>
          <Tab.Screen name="HomeTab" component={HomeTab} options={{ title: 'Home' }} />
          <Tab.Screen name="Book" component={BookScreen} options={{ title: 'Book' }} />
          <Tab.Screen name="Queue" component={QueueScreen} options={{ title: 'Walk-in' }} />
          <Tab.Screen name="StyleTab" component={StyleTab} options={{ title: 'Style' }} />
        </>
      )}
      <Tab.Screen name="Me" component={MeScreen} options={{ title: user.role === 'staff' ? 'Account' : 'Me' }} />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer
          theme={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.porcelain, primary: colors.plum } }}
          documentTitle={{ formatter: (options) => `${options?.title ?? 'Mirrorline'} · Mirrorline Hair Studio` }}
        >
          <StatusBar style="dark" />
          <Main />
        </NavigationContainer>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
