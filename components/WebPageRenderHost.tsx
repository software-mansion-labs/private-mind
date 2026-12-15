import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  const activeNonce = useRef(0);

  useEffect(() => {
    setSignInBrowserOpener((url) =>
      router.push({ pathname: '/settings/web-browser', params: { url } })
    );
    return () => setSignInBrowserOpener(null);
  }, []);

  useEffect(() => {
    webViewPageRenderer.attachHost({
      navigate: (uri, nonce) => {
        activeNonce.current = nonce;
        setNav({ uri, nonce });
      },
      run: (script, nonce) => {
        activeNonce.current = nonce;
        webRef.current?.injectJavaScript(script);
      },
      reset: () => setNav(null),
    });
    return () => webViewPageRenderer.detachHost();
  }, []);

  const handleLoadEnd = useCallback(() => {
    webRef.current?.injectJavaScript(buildPageExtractorJs(activeNonce.current));
  }, []);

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
