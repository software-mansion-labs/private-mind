import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  makeMutable,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import {
  GRADIENT_EXIT_MS,
  carriedGradientProgress,
  gradientRunMs,
  startGradientRun,
} from './gradientHandoff';
import { NewChatBackground } from './NewChatBackground';

const GRADIENT_UNMOUNT_SLACK_MS = 100;
const GRADIENT_DRIFT_PX = 28;
const GRADIENT_ENTER_SCALE = 1.05;

interface ChatBackdropState {
  gradientProgress: SharedValue<number>;
  showGradient: boolean;
  setBehindNewChat: (behindNewChat: boolean) => void;
}

const NO_BACKDROP: ChatBackdropState = {
  gradientProgress: makeMutable(0),
  showGradient: false,
  setBehindNewChat: () => {},
};

const ChatBackdropContext = createContext<ChatBackdropState>(NO_BACKDROP);

export const useChatBackdrop = () => useContext(ChatBackdropContext);

interface Props {
  startsBehindNewChat: boolean;
  children: ReactNode;
}

const ChatBackdrop = ({ startsBehindNewChat, children }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const [behindNewChat, setBehindNewChat] = useState(startsBehindNewChat);
  const [initialProgress] = useState(() =>
    carriedGradientProgress(startsBehindNewChat ? 1 : 0)
  );
  const gradientProgress = useSharedValue(initialProgress);
  const [showGradient, setShowGradient] = useState(
    startsBehindNewChat || initialProgress > 0
  );

  useEffect(() => {
    const target = behindNewChat ? 1 : 0;
    startGradientRun(target);
    gradientProgress.set(
      withTiming(target, {
        duration: gradientRunMs(target),
        easing: Easing.out(Easing.cubic),
      })
    );
    if (behindNewChat) {
      setShowGradient(true);
      return;
    }
    const timer = setTimeout(
      () => setShowGradient(false),
      GRADIENT_EXIT_MS + GRADIENT_UNMOUNT_SLACK_MS
    );
    return () => clearTimeout(timer);
  }, [behindNewChat, gradientProgress]);

  const gradientStyle = useAnimatedStyle(() => ({
    opacity: gradientProgress.get(),
    transform: [
      { translateY: (1 - gradientProgress.get()) * GRADIENT_DRIFT_PX },
      {
        scale: interpolate(
          gradientProgress.get(),
          [0, 1],
          [GRADIENT_ENTER_SCALE, 1]
        ),
      },
    ],
  }));

  const backdrop = useMemo(
    () => ({ gradientProgress, showGradient, setBehindNewChat }),
    [gradientProgress, showGradient]
  );

  return (
    <ChatBackdropContext.Provider value={backdrop}>
      <View style={styles.container}>
        {showGradient && (
          <Animated.View
            style={[StyleSheet.absoluteFill, gradientStyle]}
            pointerEvents="none"
            testID="new-chat-gradient"
          >
            <NewChatBackground />
          </Animated.View>
        )}
        {children}
      </View>
    </ChatBackdropContext.Provider>
  );
};

export default ChatBackdrop;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
  });
