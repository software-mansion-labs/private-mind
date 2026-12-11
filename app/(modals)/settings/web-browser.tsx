import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { radius, space, textStyles } from '../../../constants/design-system';
import { pressedOpacity } from '../../../styles/pressable';
import {
  SITE_PERMISSION_GUARD_JS,
  handleSitePermissionMessage,
} from '../../../utils/web/sitePermissions';
import {
  addressToUrl,
  displayHostOf,
  isBrowsableUrl,
  isGoogleSignInPage,
} from '../../../utils/web/browserAddress';
import {
  BROWSER_ADDRESS_PLACEHOLDER,
  BROWSER_DONE_LABEL,
  BROWSER_GOOGLE_BLOCKED,
  WEBSITES_SCREEN_TITLE,
} from '../../../constants/copy/websites';

const ADDRESS_HEIGHT = 40;

export default function WebBrowserScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles, theme } = useThemedStyles(createStyles);
  const { url: initialUrl } = useLocalSearchParams<{ url?: string }>();
  const webRef = useRef<WebView>(null);
  const [uri, setUri] = useState<string | null>(initialUrl ?? null);
  const [address, setAddress] = useState(initialUrl ?? '');
  const [currentUrl, setCurrentUrl] = useState(initialUrl ?? '');
  const [canGoBack, setCanGoBack] = useState(false);

  const handleBack = () => {
    if (canGoBack) webRef.current?.goBack();
    else router.back();
  };

  const handleSubmitAddress = () => {
    const next = addressToUrl(address);
    if (next) setUri(next);
  };

  const handleNavigation = (state: WebViewNavigation) => {
    setCanGoBack(state.canGoBack);
    setCurrentUrl(state.url);
    setAddress(state.url);
  };

  const title = displayHostOf(currentUrl) || WEBSITES_SCREEN_TITLE;

  return (
    <View style={styles.screen}>
      <View style={[styles.body, { paddingTop: headerHeight + space.two }]}>
        <TextInput
          value={address}
          onChangeText={setAddress}
          onSubmitEditing={handleSubmitAddress}
          placeholder={BROWSER_ADDRESS_PLACEHOLDER}
          placeholderTextColor={theme.text.defaultTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          selectTextOnFocus
          autoFocus={!initialUrl}
          style={styles.address}
          testID="web-browser-address"
        />
        {isGoogleSignInPage(currentUrl) && (
          <Text style={styles.notice} testID="web-browser-google-blocked">
            {BROWSER_GOOGLE_BLOCKED}
          </Text>
        )}
        {uri && (
          <WebView
            ref={webRef}
            source={{ uri }}
            originWhitelist={['http://*', 'https://*']}
            onShouldStartLoadWithRequest={(request) =>
              isBrowsableUrl(request.url)
            }
            javaScriptEnabled
            domStorageEnabled
            injectedJavaScriptBeforeContentLoaded={SITE_PERMISSION_GUARD_JS}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
            mediaCapturePermissionGrantType="deny"
            geolocationEnabled={false}
            setSupportMultipleWindows={false}
            onNavigationStateChange={handleNavigation}
            onMessage={(event) =>
              handleSitePermissionMessage(
                event.nativeEvent.data,
                event.nativeEvent.url
              )
            }
            style={[styles.webview, { marginBottom: insets.bottom }]}
            testID="web-browser-view"
          />
        )}
      </View>
      <GlassScreenHeader
        title={title}
        onBack={handleBack}
        sheet
        trailing={
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            style={({ pressed }) => pressed && pressedOpacity}
            testID="web-browser-done"
          >
            <Text style={styles.done}>{BROWSER_DONE_LABEL}</Text>
          </Pressable>
        }
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    body: {
      flex: 1,
      gap: space.two,
    },
    address: {
      ...textStyles.bodySecondaryRegular,
      height: ADDRESS_HEIGHT,
      marginHorizontal: space.four,
      paddingHorizontal: space.three,
      borderRadius: radius.twelve,
      backgroundColor: theme.bg.main,
      color: theme.text.primary,
    },
    notice: {
      ...textStyles.bodySecondaryRegular,
      marginHorizontal: space.four,
      color: theme.text.warning,
    },
    webview: {
      flex: 1,
      backgroundColor: theme.bg.main,
    },
    done: {
      ...textStyles.bodyPrimaryMedium,
      color: theme.text.primary,
    },
  });
