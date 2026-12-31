import React, { useCallback, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import Toast, {
  type ToastConfig,
  type ToastShowParams,
} from 'react-native-toast-message';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Theme } from '../styles/colors';
import { radius, space } from '../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../constants/font-scale';
import { useThemedStyles } from '../hooks/useThemedStyles';
import CloseIcon from '../assets/icons/close.svg';
import { fontFamily, fontSizes } from '../styles/fontStyles';
import { openAppSettings } from '../utils/openAppSettings';
import { pressedOpacity } from '../styles/pressable';
import { Glass } from './Glass';
import { useWindowSideInsets } from './safe-area/SideSafeArea';
import { useFoldDivisions } from '../hooks/useFoldDivisions';
import { useModalCoversTheChat } from '../hooks/useModalCoversTheChat';
import { useChatPaneSides } from '../hooks/useChatPaneSides';
import { useChatHeaderStore } from '../store/chatHeaderStore';
import {
  columnFold,
  DEFAULT_FOLD_SIDE,
  spanBesideFold,
  SYSTEM_MODAL_FOLD_SIDE,
  type FoldSide,
  type Frame,
  type Span,
} from '../constants/fold';

const NAV_HEADER_HEIGHT = Platform.OS === 'ios' ? 44 : 56;
const NAV_BAR_SPACE_BELOW_ITEMS = 10;
const TOAST_HEADER_GAP = 2;
const CLOSE_HIT_SLOP = 12;

export const toastTopOffset = (
  safeAreaTop: number,
  headerBottom: number | null = null
) =>
  headerBottom === null
    ? safeAreaTop + NAV_HEADER_HEIGHT + TOAST_HEADER_GAP
    : headerBottom - NAV_BAR_SPACE_BELOW_ITEMS + TOAST_HEADER_GAP;

const TOAST_MAX_WIDTH = 440;

interface ToastPlace {
  windowWidth: number;
  sides: { left: number; right: number };
  divisions: readonly Frame[];
  side: FoldSide;
  paneLeft: number;
  paneRight: number;
}

export const toastSpan = ({
  windowWidth,
  sides,
  divisions,
  side,
  paneLeft,
  paneRight,
}: ToastPlace): Span => {
  const fold = columnFold(divisions, windowWidth);
  if (fold) return spanBesideFold(fold, side, windowWidth, sides);
  return {
    from: Math.max(sides.left, paneLeft),
    to: windowWidth - sides.right - paneRight,
  };
};

interface ToastActionProps {
  label: string;
  testID: string;
  onPress: () => void;
}

const ToastAction = ({ label, testID, onPress }: ToastActionProps) => {
  const { styles } = useThemedStyles(createStyles);

  const handlePress = () => {
    Toast.hide();
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      cancelable={false}
      accessibilityRole="button"
      style={({ pressed }) => [styles.toastAction, pressed && pressedOpacity]}
      testID={testID}
    >
      <Text
        style={styles.toastActionLabel}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {label}
      </Text>
    </Pressable>
  );
};

const AppToast: React.FC = () => {
  const { styles, theme } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const sides = useWindowSideInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { left: paneLeft, right: paneRight } = useChatPaneSides();
  const divisions = useFoldDivisions();
  const modalCoversTheChat = useModalCoversTheChat();
  const chatHeaderBottom = useChatHeaderStore((state) => state.bottom);
  const [askedSide, setAskedSide] = useState<FoldSide | null>(null);
  const placeAsAsked = useCallback(
    (shown: ToastShowParams) => setAskedSide(shown.props?.foldSide ?? null),
    []
  );
  const sideInFront = modalCoversTheChat
    ? SYSTEM_MODAL_FOLD_SIDE
    : DEFAULT_FOLD_SIDE;
  const side = askedSide ?? sideInFront;
  const span = toastSpan({
    windowWidth,
    sides,
    divisions,
    side,
    paneLeft,
    paneRight,
  });

  const toastConfig: ToastConfig = {
    defaultToast: ({ text1, props }) => (
      <Glass
        radius={radius.eighteen}
        interactive={false}
        fallbackTint={theme.bg.toast}
        style={styles.toastContainer}
      >
        <View style={styles.toastBody}>
          <Text
            style={styles.toastText}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {text1}
          </Text>
          {props?.settings && (
            <ToastAction
              label="Open Settings"
              testID="toast-open-settings"
              onPress={openAppSettings}
            />
          )}
          {props?.onRetry && (
            <ToastAction
              label="Retry"
              testID="toast-retry"
              onPress={props.onRetry}
            />
          )}
        </View>
        <Pressable
          onPress={() => Toast.hide()}
          cancelable={false}
          hitSlop={CLOSE_HIT_SLOP}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          style={({ pressed }) => [
            styles.toastCloseButton,
            pressed && pressedOpacity,
          ]}
          testID="toast-close"
        >
          <CloseIcon width={13} height={13} style={styles.toastIcon} />
        </Pressable>
      </Glass>
    ),
  };

  const renderToast = () => {
    return (
      <View
        style={[
          StyleSheet.absoluteFill,
          { left: span.from, right: windowWidth - span.to },
        ]}
        pointerEvents="box-none"
        testID="toast-area"
      >
        <Toast
          config={toastConfig}
          topOffset={toastTopOffset(
            insets.top,
            modalCoversTheChat ? null : chatHeaderBottom
          )}
          onShow={placeAsAsked}
        />
      </View>
    );
  };

  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{renderToast()}</FullWindowOverlay>;
  } else {
    return renderToast();
  }
};

export default AppToast;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    toastContainer: {
      width: '90%',
      maxWidth: TOAST_MAX_WIDTH,
      padding: space.four,
      flexDirection: 'row',
    },
    toastBody: {
      width: '80%',
    },
    toastText: {
      color: theme.text.primary,
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.sm,
    },
    toastAction: {
      marginTop: space.three,
      alignSelf: 'flex-start',
      paddingVertical: space.two,
      paddingHorizontal: space.four,
      borderRadius: radius.full,
      backgroundColor: theme.bg.main,
    },
    toastActionLabel: {
      color: theme.text.contrastPrimary,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
    },
    toastCloseButton: {
      width: '20%',
      alignItems: 'flex-end',
      marginTop: 3,
    },
    toastIcon: {
      color: theme.text.primary,
    },
  });
