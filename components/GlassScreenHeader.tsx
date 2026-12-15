import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ImageSourcePropType,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from 'expo-router';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { usesNativeHeader } from '../constants/native-header';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { useTheme } from '../context/ThemeContext';
import { Theme } from '../styles/colors';
import { pressedOpacity } from '../styles/pressable';
import { fontFamily, fontSizes } from '../styles/fontStyles';
import ArrowLeftIcon from '../assets/icons/arrow-left.svg';
import CloseIcon from '../assets/icons/close.svg';
import HeaderGlassButton, { headerGlassButtonFill } from './HeaderGlassButton';
import { GlassScrollEdge } from './chat-screen/GlassScrollEdge';
import { GLASS_BUTTON_SIZE, HEADER_EDGE_PX } from '../constants/header-actions';
import { space } from '../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../constants/font-scale';
import { Feedback } from '../utils/Feedback';
import { screenHeaderHeight } from '../constants/screen-header';

const LEADING_ICONS = {
  back: { Icon: ArrowLeftIcon, size: 20, label: 'Back' },
  close: { Icon: CloseIcon, size: 16, label: 'Close' },
};

const NATIVE_LEADING_ICONS = {
  back: require('../assets/icons/header/back.png'),
  close: require('../assets/icons/header/close.png'),
};

const NativeHeaderScopeContext = createContext(false);

export const NativeHeaderScope = ({
  children,
}: {
  children: React.ReactNode;
}) => (
  <NativeHeaderScopeContext.Provider value={usesNativeHeader()}>
    {children}
  </NativeHeaderScopeContext.Provider>
);

export const useInNativeHeaderScope = () =>
  useContext(NativeHeaderScopeContext);

const TITLE_SIDE_SPACE = GLASS_BUTTON_SIZE + HEADER_EDGE_PX * 2;
const SHEET_TOP_INSET = space.four;

const useHeaderTopInset = (sheet: boolean) => {
  const insets = useSafeAreaInsets();
  return sheet && Platform.OS === 'ios' ? SHEET_TOP_INSET : insets.top;
};

export const useGlassScreenHeaderHeight = (sheet = false) => {
  const window = useWindowDimensions();
  const topInset = useHeaderTopInset(sheet);
  const nativeHeaderHeight = useContext(HeaderHeightContext);
  const native = useInNativeHeaderScope();
  return native && nativeHeaderHeight !== undefined
    ? nativeHeaderHeight
    : screenHeaderHeight(window, sheet, topInset);
};

export interface NativeHeaderButton {
  label: string;
  accessibilityLabel: string;
  icon: ImageSourcePropType;
  onPress: () => void;
  badge: number;
  badgeStyle: { color: string; backgroundColor: string; fontFamily: string };
  identifier: string;
}

interface Props {
  title: string;
  titleIcon?: React.ReactNode;
  onBack: () => void;
  sheet?: boolean;
  icon?: keyof typeof LEADING_ICONS;
  trailing?: React.ReactNode;
  nativeTrailing?: NativeHeaderButton;
}

interface HeaderSlot {
  get: () => React.ReactNode;
  set: (node: React.ReactNode) => void;
  subscribe: (listener: () => void) => () => void;
}

const createHeaderSlot = (): HeaderSlot => {
  let node: React.ReactNode = null;
  const listeners = new Set<() => void>();
  return {
    get: () => node,
    set: (next) => {
      if (next === node) return;
      node = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

const SlotContent = ({ slot }: { slot: HeaderSlot }) => (
  <>{useSyncExternalStore(slot.subscribe, slot.get)}</>
);

const NativeHeaderTitle = ({
  iconSlot,
  children,
}: {
  iconSlot: HeaderSlot;
  children: string;
}) => {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.nativeTitle}>
      <SlotContent slot={iconSlot} />
      <Text
        numberOfLines={1}
        style={styles.title}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {children}
      </Text>
    </View>
  );
};

const titleRendererFor =
  (iconSlot: HeaderSlot) =>
  ({ children }: { children: string }) => (
    <NativeHeaderTitle iconSlot={iconSlot}>{children}</NativeHeaderTitle>
  );

const NativeScreenHeader = ({
  title,
  titleIcon,
  onBack,
  icon = 'back',
  nativeTrailing,
}: Props) => {
  const navigation = useNavigation();
  const { theme } = useTheme();
  const itemTint = theme.text.primary;
  const headerHeight = useContext(HeaderHeightContext);
  const [slots] = useState(() => {
    const iconSlot = createHeaderSlot();
    return { icon: iconSlot, renderTitle: titleRendererFor(iconSlot) };
  });
  const onBackRef = useRef(onBack);
  const onTrailingPressRef = useRef(nativeTrailing?.onPress);

  useLayoutEffect(() => {
    onBackRef.current = onBack;
    onTrailingPressRef.current = nativeTrailing?.onPress;
    slots.icon.set(titleIcon);
  });

  const trailingLabel = nativeTrailing?.label;
  const trailingAccessibilityLabel = nativeTrailing?.accessibilityLabel;
  const trailingIcon = nativeTrailing?.icon;
  const trailingBadge = nativeTrailing?.badge ?? 0;
  const trailingBadgeStyle = nativeTrailing?.badgeStyle;
  const trailingIdentifier = nativeTrailing?.identifier;

  useLayoutEffect(() => {
    const { label } = LEADING_ICONS[icon];
    navigation.setOptions({
      title,
      headerTitle: slots.renderTitle,
      headerBackVisible: false,
      unstable_headerLeftItems: () => [
        {
          type: 'button',
          label,
          icon: { type: 'image', source: NATIVE_LEADING_ICONS[icon] },
          onPress: () => {
            Feedback.navigate();
            onBackRef.current();
          },
          accessibilityLabel: label,
          identifier: 'glass-header-back',
          tintColor: itemTint,
        },
      ],
      unstable_headerRightItems:
        trailingLabel && trailingIcon
          ? () => [
              {
                type: 'button',
                label: trailingLabel,
                icon: { type: 'image', source: trailingIcon },
                onPress: () => {
                  Feedback.navigate();
                  onTrailingPressRef.current?.();
                },
                accessibilityLabel: trailingAccessibilityLabel,
                identifier: trailingIdentifier,
                tintColor: itemTint,
                badge:
                  trailingBadge > 0
                    ? { value: trailingBadge, style: trailingBadgeStyle }
                    : undefined,
              },
            ]
          : undefined,
    });
  }, [
    navigation,
    title,
    icon,
    slots,
    itemTint,
    trailingLabel,
    trailingAccessibilityLabel,
    trailingIcon,
    trailingBadge,
    trailingBadgeStyle,
    trailingIdentifier,
  ]);

  return <GlassScrollEdge anchor={headerHeight ?? 0} />;
};

const GlassScreenHeader = (props: Props) =>
  useInNativeHeaderScope() ? (
    <NativeScreenHeader {...props} />
  ) : (
    <JsScreenHeader {...props} />
  );

const JsScreenHeader = ({
  title,
  titleIcon,
  onBack,
  sheet = false,
  icon = 'back',
  trailing,
}: Props) => {
  const { Icon, size, label } = LEADING_ICONS[icon];
  const { styles } = useThemedStyles(createStyles);
  const topInset = useHeaderTopInset(sheet);
  const headerHeight = useGlassScreenHeaderHeight(sheet);

  const handleBack = () => {
    Feedback.navigate();
    onBack();
  };

  return (
    <>
      <GlassScrollEdge anchor={headerHeight} />
      <View
        style={[styles.bar, { top: topInset, height: headerHeight - topInset }]}
        pointerEvents="box-none"
      >
        <View style={styles.titleContainer} pointerEvents="none">
          {titleIcon}
          <Text
            numberOfLines={1}
            style={styles.title}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {title}
          </Text>
        </View>
        <HeaderGlassButton edge="leading">
          <Pressable
            onPress={handleBack}
            style={({ pressed }) => [
              headerGlassButtonFill,
              pressed && pressedOpacity,
            ]}
            hitSlop={15}
            accessibilityRole="button"
            accessibilityLabel={label}
            testID="glass-header-back"
          >
            <Icon width={size} height={size} style={styles.icon} />
          </Pressable>
        </HeaderGlassButton>
        {trailing && <View style={styles.trailing}>{trailing}</View>}
      </View>
    </>
  );
};

export default GlassScreenHeader;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    bar: {
      position: 'absolute',
      left: 0,
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
    },
    titleContainer: {
      ...StyleSheet.absoluteFill,
      flexDirection: 'row',
      gap: space.two,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: TITLE_SIDE_SPACE,
    },
    nativeTitle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    title: {
      flexShrink: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    icon: {
      color: theme.text.primary,
    },
    trailing: {
      marginLeft: 'auto',
    },
  });
