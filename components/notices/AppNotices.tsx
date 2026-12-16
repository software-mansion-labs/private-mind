import React, {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { ThemeProvider } from '../../context/ThemeContext';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { useNoticeStore } from '../../store/noticeStore';
import { radius } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { Glass } from '../Glass';
import { pressedOpacity } from '../../styles/pressable';
import CloseIcon from '../../assets/icons/close.svg';
import { useFoldDivisions } from '../../hooks/useFoldDivisions';
import { spanClearOfFold } from '../../constants/fold';
import { REGULAR_WIDTH_SHEET_MAX } from '../../constants/bottom-sheet';

const STACK_GAP = 8;
const HEADER_CLEARANCE = 16;
const DISMISS_HIT_SLOP = 12;
const DISMISS_ICON_SIZE = 13;

const NoticesPushContext = createContext(0);

export const useNoticesPush = () => useContext(NoticesPushContext);

interface Props {
  children: ReactNode;
}

const AppNotices = ({ children }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const notices = useNoticeStore((state) => state.notices);
  const dismissNotice = useNoticeStore((state) => state.dismissNotice);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const divisions = useFoldDivisions();
  const clearOfRailAndFold = useMemo(() => {
    const span = spanClearOfFold(windowWidth, insets, divisions);
    return { left: span.from, right: windowWidth - span.to };
  }, [divisions, windowWidth, insets]);
  const hasNotices = notices.length > 0;
  const [stackHeight, setStackHeight] = useState(0);
  const contentInsets = hasNotices
    ? { ...insets, top: Math.max(insets.top, stackHeight) }
    : insets;

  const measureStack = (event: LayoutChangeEvent) =>
    setStackHeight(event.nativeEvent.layout.height);

  return (
    <View style={styles.root}>
      <NoticesPushContext.Provider value={contentInsets.top - insets.top}>
        <SafeAreaInsetsContext.Provider value={contentInsets}>
          <ThemeProvider>
            <View style={styles.content}>{children}</View>
          </ThemeProvider>
        </SafeAreaInsetsContext.Provider>
      </NoticesPushContext.Provider>
      {hasNotices && (
        <View
          style={[
            styles.stack,
            clearOfRailAndFold,
            { paddingTop: insets.top + STACK_GAP },
          ]}
          onLayout={measureStack}
          pointerEvents="box-none"
          testID="notice-stack"
        >
          {notices.map((notice) => (
            <Glass
              key={notice.id}
              radius={radius.eighteen}
              interactive={false}
              fallbackTint={theme.bg.toast}
              style={styles.card}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID={`notice-${notice.id}`}
            >
              <View
                style={styles.badge}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Text style={styles.badgeMark} allowFontScaling={false}>
                  !
                </Text>
              </View>
              <View style={styles.copy}>
                <Text
                  style={styles.title}
                  maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                >
                  {notice.title}
                </Text>
                {!!notice.message && (
                  <Text
                    style={styles.message}
                    maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                  >
                    {notice.message}
                  </Text>
                )}
              </View>
              {!!notice.onDismiss && (
                <Pressable
                  onPress={() => dismissNotice(notice)}
                  hitSlop={DISMISS_HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss"
                  style={({ pressed }) => [
                    styles.dismiss,
                    pressed && pressedOpacity,
                  ]}
                  testID={`notice-${notice.id}-dismiss`}
                >
                  <CloseIcon
                    width={DISMISS_ICON_SIZE}
                    height={DISMISS_ICON_SIZE}
                    style={styles.dismissIcon}
                  />
                </Pressable>
              )}
            </Glass>
          ))}
        </View>
      )}
    </View>
  );
};

export default AppNotices;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    stack: {
      position: 'absolute',
      top: 0,
      alignItems: 'center',
      gap: STACK_GAP,
      paddingHorizontal: 12,
      paddingBottom: HEADER_CLEARANCE,
    },
    card: {
      width: '100%',
      maxWidth: REGULAR_WIDTH_SHEET_MAX,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      padding: 12,
    },
    badge: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.text.warning,
    },
    badgeMark: {
      color: theme.bg.softPrimary,
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
    },
    copy: {
      flex: 1,
      gap: 2,
      paddingTop: 2,
    },
    title: {
      color: theme.text.primary,
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
    },
    message: {
      color: theme.text.defaultSecondary,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
    },
    dismiss: {
      paddingTop: 4,
    },
    dismissIcon: {
      color: theme.text.primary,
    },
    content: {
      flex: 1,
    },
  });
