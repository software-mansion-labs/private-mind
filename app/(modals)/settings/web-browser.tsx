import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SearchField from '../../../components/SearchField';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { space, textStyles } from '../../../constants/design-system';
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
import { notifyBrowserClosed } from '../../../utils/web/agent/signInPrompt';
import { shareBrowserCookiesWithFetch } from '../../../modules/web-session';
import {
  BROWSER_ADDRESS_PLACEHOLDER,
  BROWSER_GOOGLE_BLOCKED,
  WEBSITES_SCREEN_TITLE,
} from '../../../constants/copy/websites';

export default function WebBrowserScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles);
  const { url: initialUrl } = useLocalSearchParams<{ url?: string }>();
  const webRef = useRef<WebView>(null);
  useEffect(
    () => () => {
      void shareBrowserCookiesWithFetch().finally(notifyBrowserClosed);
    },
    []
  );
  const [uri, setUri] = useState<string | null>(initialUrl ?? null);
  const [address, setAddress] = useState(initialUrl ?? '');
  const [currentUrl, setCurrentUrl] = useState(initialUrl ?? '');

  const handleSubmitAddress = () => {
    const next = addressToUrl(address);
    if (next) setUri(next);
  };

  const handleNavigation = (state: WebViewNavigation) => {
    setCurrentUrl(state.url);
    setAddress(state.url);
  };

  const title = displayHostOf(currentUrl) || WEBSITES_SCREEN_TITLE;

  return (
    <View style={styles.screen}>
      <View style={[styles.body, { paddingTop: headerHeight + space.two }]}>
        <SearchField
          value={address}
          onChangeText={setAddress}
          onSubmitEditing={handleSubmitAddress}
          placeholder={BROWSER_ADDRESS_PLACEHOLDER}
          keyboardType="url"
          returnKeyType="go"
          selectTextOnFocus
          autoFocus={!initialUrl}
          surfaceStyle={styles.address}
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
            allowsBackForwardNavigationGestures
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
        onBack={() => router.back()}
        icon="close"
        sheet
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
      marginHorizontal: space.four,
    },
    notice: {
      ...textStyles.bodySecondaryRegular,
      marginHorizontal: space.four,
      color: theme.text.warning,
    },
    webview: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
  });
