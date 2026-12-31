import React, { useEffect, useMemo } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SQLiteProvider } from 'expo-sqlite';
import { initDatabase } from '../database/db';
import ModelUpdateSheet from '../components/bottomSheets/ModelUpdateSheet';
import PrivacySheet from '../components/bottomSheets/PrivacySheet';
import MilestoneSheet from '../components/bottomSheets/MilestoneSheet';
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_400Regular_Italic,
  DMSans_500Medium_Italic,
  DMSans_600SemiBold_Italic,
} from '@expo-google-fonts/dm-sans';
import { fontFamily } from '../styles/fontStyles';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { Theme } from '../styles/colors';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import AppToast from '../components/AppToast';
import AppNotices from '../components/notices/AppNotices';
import { useUnsupportedCpuNotice } from '../hooks/useUnsupportedCpuNotice';
import { useAndroidSupportEndingNotice } from '../hooks/useAndroidSupportEndingNotice';
import { useTurnResumesOnForeground } from '../hooks/useTurnResumesOnForeground';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
} from 'expo-router';
import { VectorStoreProvider } from '../context/VectorStoreContext';
import * as SplashScreen from 'expo-splash-screen';
import SplashScreenAnimation from '../components/SplashScreenAnimation';
import { initExecutorch } from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { removeBundledModelLeftovers } from '../utils/bundledModelCleanup';
import { noteAppLaunch } from '../utils/reviewPrompt';
import { useDownloadsSurviveBackground } from '../hooks/useDownloadsSurviveBackground';
import {
  isModalRoute,
  MODAL_ROUTES,
  MODAL_ROUTES_WITH_OWN_STACK,
} from '../constants/modal-routes';
import { usesNativeHeader } from '../constants/native-header';
import { installGlobalErrorHandler } from '../utils/globalErrorHandler';
import ErrorReportContextTracker from '../components/ErrorReportContextTracker';
import SafeAreaTopFloor from '../components/safe-area/SafeAreaTopFloor';
import { ReservedRegionsProvider } from 'react-native-reserved-regions';
import SideSafeArea from '../components/safe-area/SideSafeArea';
import { NativeHeaderScope } from '../components/GlassScreenHeader';
import { useNativeModalHeaderOptions } from '../hooks/useNativeModalHeaderOptions';
import { OnFoldSide } from '../components/fold/FoldSide';
import { SYSTEM_MODAL_FOLD_SIDE } from '../constants/fold';
import { modalFloatsAsCard } from '../constants/modal-card';
import ModalCard from '../components/ModalCard';

installGlobalErrorHandler();

initExecutorch({ resourceFetcher: ExpoResourceFetcher });

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: false, duration: 0 });

const opensOwnStack = (routeName: string) =>
  MODAL_ROUTES_WITH_OWN_STACK.includes(routeName);

const insetsItsOwnScreens = (routeName: string) =>
  usesNativeHeader() && opensOwnStack(routeName);

function ModalContentFrame({
  routeName,
  onDismiss,
  children,
}: {
  routeName: string;
  onDismiss: () => void;
  children: React.ReactNode;
}) {
  const { styles } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const floatsAsCard =
    modalFloatsAsCard(useWindowDimensions()) && isModalRoute(routeName);
  if (floatsAsCard) {
    return (
      <ModalCard onDismiss={onDismiss}>
        <NativeHeaderScope>{children}</NativeHeaderScope>
      </ModalCard>
    );
  }
  return (
    <SafeAreaProvider
      style={styles.modalFrame}
      initialMetrics={{ insets, frame }}
    >
      <OnFoldSide side={SYSTEM_MODAL_FOLD_SIDE}>
        <NativeHeaderScope>
          {insetsItsOwnScreens(routeName) ? (
            children
          ) : (
            <SideSafeArea style={styles.fill}>{children}</SideSafeArea>
          )}
        </NativeHeaderScope>
      </OnFoldSide>
    </SafeAreaProvider>
  );
}

const FRAMED_ROUTES: readonly string[] = [
  ...MODAL_ROUTES,
  '(modals)/select-starting-model',
];

const renderScreenLayout = ({
  route,
  navigation,
  children,
}: {
  route: { name: string };
  navigation: { goBack: () => void };
  children: React.ReactElement;
}) =>
  FRAMED_ROUTES.includes(route.name) ? (
    <ModalContentFrame routeName={route.name} onDismiss={navigation.goBack}>
      {children}
    </ModalContentFrame>
  ) : (
    children
  );

function RootNavigator() {
  const nativeHeaderOptions = useNativeModalHeaderOptions();
  const modalsFloatAsCards = modalFloatsAsCard(useWindowDimensions());
  useTurnResumesOnForeground();
  useDownloadsSurviveBackground();
  useUnsupportedCpuNotice();
  useAndroidSupportEndingNotice();
  useEffect(() => {
    SplashScreen.hideAsync();
    noteAppLaunch();
    removeBundledModelLeftovers().catch((error) =>
      console.warn('Failed to clean up leftover model files', error)
    );
  }, []);

  return (
    <Stack
      screenOptions={{ headerShown: false }}
      screenLayout={renderScreenLayout}
    >
      <Stack.Screen name="(drawer)" />
      {MODAL_ROUTES.map((name) => (
        <Stack.Screen
          key={name}
          name={name}
          options={{
            ...nativeHeaderOptions,
            headerShown:
              nativeHeaderOptions.headerShown && !opensOwnStack(name),
            presentation: modalsFloatAsCards ? 'transparentModal' : 'modal',
            animation: modalsFloatAsCards ? 'fade' : undefined,
          }}
        />
      ))}
      <Stack.Screen
        name="(modals)/onboarding"
        options={{
          headerShown: false,
          gestureEnabled: false,
          animation: 'none',
        }}
      />
      <Stack.Screen
        name="(modals)/select-starting-model"
        options={{
          headerShown: false,
          gestureEnabled: false,
          presentation: 'modal',
        }}
      />
    </Stack>
  );
}

function AppNavigationTheme({ children }: { children: React.ReactNode }) {
  const { theme, isDark } = useTheme();
  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: theme.bg.softPrimary },
    };
  }, [isDark, theme.bg.softPrimary]);
  return (
    <NavigationThemeProvider value={navigationTheme}>
      {children}
    </NavigationThemeProvider>
  );
}

function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

export default function Layout() {
  useFonts({
    [fontFamily.regular]: DMSans_400Regular,
    [fontFamily.medium]: DMSans_500Medium,
    [fontFamily.bold]: DMSans_600SemiBold,
    [fontFamily.regularItalic]: DMSans_400Regular_Italic,
    [fontFamily.mediumItalic]: DMSans_500Medium_Italic,
    [fontFamily.boldItalic]: DMSans_600SemiBold_Italic,
  });

  return (
    <GestureHandlerRootView>
      <ReservedRegionsProvider style={rootStyles.fill}>
        <SafeAreaTopFloor>
          <SQLiteProvider databaseName="executorch.db" onInit={initDatabase}>
            <ThemeProvider>
              <AppNotices>
                <VectorStoreProvider>
                  <KeyboardProvider>
                    <BottomSheetModalProvider>
                      <ErrorReportContextTracker />
                      <AppNavigationTheme>
                        <RootNavigator />
                      </AppNavigationTheme>
                      <ModelUpdateSheet />
                      <PrivacySheet />
                      <MilestoneSheet />
                      {Platform.OS === 'android' && <ThemedStatusBar />}
                    </BottomSheetModalProvider>
                    <AppToast />
                  </KeyboardProvider>
                </VectorStoreProvider>
              </AppNotices>
              <SplashScreenAnimation />
            </ThemeProvider>
          </SQLiteProvider>
        </SafeAreaTopFloor>
      </ReservedRegionsProvider>
    </GestureHandlerRootView>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    modalFrame: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    fill: {
      flex: 1,
    },
  });

const rootStyles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
