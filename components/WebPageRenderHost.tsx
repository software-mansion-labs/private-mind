import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { WebView } from 'react-native-webview';
import {
  SCRAPE_HOST_OFFSCREEN_HEIGHT,
  SCRAPE_HOST_OFFSCREEN_TOP,
} from '../constants/web';
import { buildPageExtractorJs } from '../utils/web/agent/pageExtractorJs';
import {
  isAllowedRenderNavigation,
  webViewPageRenderer,
} from '../utils/web/agent/pageRenderer';
import { setSignInBrowserOpener } from '../utils/web/agent/signInPrompt';
import {
  SITE_PERMISSION_GUARD_JS,
  handleSitePermissionMessage,
} from '../utils/web/sitePermissions';

type Navigation = { uri: string; nonce: number };

const WebPageRenderHost = () => {
  const webRef = useRef<WebView>(null);
  const [nav, setNav] = useState<Navigation | null>(null);

  useEffect(() => {
    setSignInBrowserOpener((url) =>
      router.push({ pathname: '/settings/web-browser', params: { url } })
    );
    return () => setSignInBrowserOpener(null);
  }, []);

  useEffect(() => {
    webViewPageRenderer.attachHost({
      navigate: (uri, nonce) => setNav({ uri, nonce }),
      reset: () => setNav(null),
    });
    return () => webViewPageRenderer.detachHost();
  }, []);

  const extractor = useMemo(
    () => (nav ? buildPageExtractorJs(nav.nonce) : undefined),
    [nav]
  );

  const handleLoadEnd = useCallback(() => {
    if (extractor) webRef.current?.injectJavaScript(extractor);
  }, [extractor]);

  const handleMessage = useCallback(
    (event: { nativeEvent: { data: string; url?: string } }) => {
      const { data, url } = event.nativeEvent;
      if (handleSitePermissionMessage(data, url)) return;
      webViewPageRenderer.handleMessage(data);
    },
    []
  );

  return (
    <View style={styles.hidden} pointerEvents="none">
      {nav && (
        <WebView
          key={nav.nonce}
          ref={webRef}
          source={{ uri: nav.uri }}
          originWhitelist={['http://*', 'https://*']}
          onShouldStartLoadWithRequest={(request) =>
            isAllowedRenderNavigation(request.url)
          }
          javaScriptEnabled
          domStorageEnabled
          injectedJavaScriptBeforeContentLoaded={SITE_PERMISSION_GUARD_JS}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
          mediaCapturePermissionGrantType="deny"
          geolocationEnabled={false}
          mediaPlaybackRequiresUserAction
          allowsInlineMediaPlayback={false}
          setSupportMultipleWindows={false}
          onLoadEnd={handleLoadEnd}
          onMessage={handleMessage}
          style={styles.webview}
        />
      )}
    </View>
  );
};

export default WebPageRenderHost;

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    top: SCRAPE_HOST_OFFSCREEN_TOP,
    left: 0,
    width: '100%',
    height: SCRAPE_HOST_OFFSCREEN_HEIGHT,
  },
  webview: {
    flex: 1,
  },
});
