import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SQLiteProvider } from 'expo-sqlite';
import { initDatabase } from '../database/db';
import ModelUpdateSheet from '../components/bottomSheets/ModelUpdateSheet';
import PrivacySheet from '../components/bottomSheets/PrivacySheet';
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
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import AppToast from '../components/AppToast';
import AppNotices from '../components/notices/AppNotices';
import { useUnsupportedCpuNotice } from '../hooks/useUnsupportedCpuNotice';
import { useAndroidSupportEndingNotice } from '../hooks/useAndroidSupportEndingNotice';
import { useTurnResumesOnForeground } from '../hooks/useTurnResumesOnForeground';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { VectorStoreProvider } from '../context/VectorStoreContext';
import * as SplashScreen from 'expo-splash-screen';
import SplashScreenAnimation from '../components/SplashScreenAnimation';
import { initExecutorch } from 'react-native-executorch/legacy';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';
import { removeBundledModelLeftovers } from '../utils/bundledModelCleanup';
import { noteAppLaunch } from '../utils/reviewPrompt';
import { useDownloadsSurviveBackground } from '../hooks/useDownloadsSurviveBackground';

initExecutorch({ resourceFetcher: ExpoResourceFetcher });

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: false, duration: 0 });

function RootNavigator() {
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
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(drawer)" />
      <Stack.Screen
        name="(modals)/add-local-model"
        options={{
          headerShown: false,
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="(modals)/add-remote-model"
        options={{
          headerShown: false,
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="(modals)/edit-local-model/[modelId]"
        options={{
          headerShown: false,
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="(modals)/edit-remote-model/[modelId]"
        options={{
          headerShown: false,
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="(modals)/app-info"
        options={{
          headerShown: false,
          animation: 'ios_from_right',
        }}
      />
      <Stack.Screen
        name="(modals)/custom-system-prompt"
        options={{
          headerShown: false,
          animation: 'ios_from_right',
        }}
      />
      <Stack.Screen
        name="(modals)/read-aloud-settings"
        options={{
          headerShown: false,
          animation: 'ios_from_right',
        }}
      />
      <Stack.Screen
        name="(modals)/read-aloud-voices"
        options={{
          headerShown: false,
          animation: 'ios_from_right',
        }}
      />
      <Stack.Screen
        name="(modals)/read-aloud-language"
        options={{
          headerShown: false,
          animation: 'ios_from_right',
        }}
      />
      <Stack.Screen
        name="(modals)/read-aloud-custom-voice"
        options={{
          headerShown: false,
          animation: 'ios_from_right',
        }}
      />
      <Stack.Screen
        name="(modals)/model-family/[family]"
        options={{
          headerShown: false,
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="(modals)/downloads"
        options={{
          headerShown: false,
          presentation: 'modal',
        }}
      />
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
      <SQLiteProvider databaseName="executorch.db" onInit={initDatabase}>
        <ThemeProvider>
          <AppNotices>
            <VectorStoreProvider>
              <KeyboardProvider>
                <BottomSheetModalProvider>
                  <RootNavigator />
                  <ModelUpdateSheet />
                  <PrivacySheet />
                  {Platform.OS === 'android' && <ThemedStatusBar />}
                </BottomSheetModalProvider>
                <AppToast />
              </KeyboardProvider>
            </VectorStoreProvider>
          </AppNotices>
          <SplashScreenAnimation />
        </ThemeProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}
