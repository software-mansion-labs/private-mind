import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { startPhantomChat } from '../../utils/startPhantomChat';
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
} from 'expo-router';
import { ASK_LINK_PARAM, questionFromLink } from '../../utils/askLink';
import { configureReanimatedLogger } from 'react-native-reanimated';
import NewChatHeaderButton from '../../components/NewChatHeaderButton';
import { useSQLiteContext } from 'expo-sqlite';
import useDefaultHeader from '../../hooks/useDefaultHeader';
import { StyleSheet, View } from 'react-native';
import { NewChatBackground } from '../../components/chat-screen/NewChatBackground';
import { useBackdropBehindNotices } from '../../components/chat-screen/HeaderHost';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useImportChat } from '../../hooks/useImportChat';
import { useModelStore } from '../../store/modelStore';
import { useModelUpdateSheetStore } from '../../store/modelUpdateSheetStore';
import { useSourceStore } from '../../store/sourceStore';
import useOnboardingRedirect from '../../hooks/useOnboardingRedirect';
import NoModelWelcome from '../../components/NoModelWelcome';
import NativeHeaderHost from '../../components/chat-screen/NativeHeaderHost';
import { usesNativeHeader } from '../../constants/native-header';
import { useHeaderBarItems } from '../../hooks/useHeaderBarItems';
import { drawerShowsAnotherScreen } from '../../utils/drawerScreenShown';

const WELCOME_BACKDROP = <NewChatBackground />;

const WelcomeBackdrop = () => {
  useBackdropBehindNotices(WELCOME_BACKDROP);
  return WELCOME_BACKDROP;
};

let coldStartRedirectPending = true;

const WELCOME_ROUTE = 'index';

configureReanimatedLogger({
  strict: false,
});

export default function App() {
  const onboardingRedirect = useOnboardingRedirect();

  const navigation = useNavigation();
  const askedQuestion = questionFromLink(
    useLocalSearchParams()[ASK_LINK_PARAM]
  );
  const downloadedModels = useModelStore((state) => state.downloadedModels);
  const { loadSources } = useSourceStore();
  const hasAutoRedirectedRef = useRef(false);
  const [redirectFailed, setRedirectFailed] = useState(false);
  const db = useSQLiteContext();
  useDefaultHeader({ glass: true });

  const { styles } = useThemedStyles(createStyles);

  const openModels = useCallback(() => router.push('/model-hub'), []);

  const handleImport = useImportChat();

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  useFocusEffect(
    useCallback(() => {
      if (downloadedModels.length === 0) return;
      if (hasAutoRedirectedRef.current) return;
      hasAutoRedirectedRef.current = true;
      (async () => {
        try {
          const mode = coldStartRedirectPending
            ? 'replace-immediately'
            : 'replace';
          coldStartRedirectPending = false;
          useModelUpdateSheetStore.getState().enterNewChat();
          await startPhantomChat(db, mode, undefined, undefined, askedQuestion);
        } catch (error) {
          console.error(
            'Failed to open a chat for the downloaded model',
            error
          );
          setRedirectFailed(true);
        } finally {
          // Reset so this screen can redirect again on a future focus cycle
          // (e.g. user navigates back to / from a chat).
          hasAutoRedirectedRef.current = false;
        }
      })();
    }, [db, downloadedModels, askedQuestion])
  );

  const onboardingRedirectRef = useRef(onboardingRedirect);
  onboardingRedirectRef.current = onboardingRedirect;
  const [isFocused, setIsFocused] = useState(false);
  const [returnedFromRedirect, setReturnedFromRedirect] = useState(false);
  const [arrival, setArrival] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      if (onboardingRedirectRef.current === 'redirected') {
        setReturnedFromRedirect(true);
      }
      return () => {
        setIsFocused(false);
        if (drawerShowsAnotherScreen(WELCOME_ROUTE, navigation.getState())) {
          setArrival((count) => count + 1);
        }
      };
    }, [navigation])
  );
  const welcomeIsUncovered =
    onboardingRedirect === 'stayed' ||
    (onboardingRedirect === 'redirected' && returnedFromRedirect);

  const willRedirect = downloadedModels.length > 0 && !redirectFailed;

  useLayoutEffect(() => {
    if (usesNativeHeader()) return;
    navigation.setOptions({
      headerRight: () =>
        willRedirect ? <NewChatHeaderButton noOp glass /> : null,
    });
  }, [navigation, willRedirect]);

  const barItems = useHeaderBarItems({
    showNewChat: willRedirect,
    newChatIsNoOp: true,
  });

  const screen = (
    <View style={styles.container}>
      <WelcomeBackdrop />
      {!willRedirect && (
        <NoModelWelcome
          onChooseModel={openModels}
          onImportChat={handleImport}
          playSwarm={isFocused && welcomeIsUncovered}
          arrival={arrival}
        />
      )}
    </View>
  );

  if (!usesNativeHeader()) return screen;

  return (
    <NativeHeaderHost
      title={null}
      leftItems={barItems.leftItems}
      rightItems={barItems.rightItems}
      tintColor={barItems.tintColor}
    >
      {screen}
    </NativeHeaderHost>
  );
}

export { default as ErrorBoundary } from '../../components/ScreenErrorFallback';

const createStyles = () =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
  });
