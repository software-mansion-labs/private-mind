import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import DownloadArrowIcon from '../../assets/icons/download-arrow.svg';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useTheme } from '../../context/ThemeContext';
import {
  useActiveDownloadsStep,
  useActiveDownloadsSummary,
} from '../../hooks/useActiveDownloads';
import { DOWNLOAD_PROGRESS_RINGS } from '../../assets/icons/header/download-progress';
import type { NativeHeaderButton } from '../GlassScreenHeader';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { radius, space } from '../../constants/design-system';
import {
  GLASS_BUTTON_SIZE,
  HEADER_EDGE_PX,
} from '../../constants/header-actions';
import HeaderGlassButton, { headerGlassButtonFill } from '../HeaderGlassButton';
import { Feedback } from '../../utils/Feedback';

const IDLE_ICON_SIZE = 20;
const RING_ICON_SIZE = 16;
const RING_SIZE = 34;
const RING_STROKE = 2.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const RING_INSET = (GLASS_BUTTON_SIZE - RING_SIZE) / 2;
const BADGE_SIZE = 16;
const BADGE_BORDER = 1.5;

const NATIVE_DOWNLOADS_ICON = require('../../assets/icons/header/download.png');
const NATIVE_RING_STEPS = DOWNLOAD_PROGRESS_RINGS.length - 1;

const downloadsLabel = (count: number) =>
  count > 0 ? `Downloads, ${count} in progress` : 'Downloads';

export const useNativeDownloadsHeaderButton = (
  onPress: () => void
): NativeHeaderButton => {
  const { count, step } = useActiveDownloadsStep(NATIVE_RING_STEPS);
  const { theme } = useTheme();
  return useMemo(
    () => ({
      label: 'Downloads',
      accessibilityLabel: downloadsLabel(count),
      icon: count > 0 ? DOWNLOAD_PROGRESS_RINGS[step] : NATIVE_DOWNLOADS_ICON,
      onPress,
      badge: count,
      badgeStyle: {
        color: theme.text.onBrand,
        backgroundColor: theme.bg.main,
        fontFamily: fontFamily.bold,
      },
      identifier: 'downloads-header-button',
    }),
    [count, step, onPress, theme]
  );
};

interface Props {
  onPress: () => void;
}

const DownloadsHeaderButton = ({ onPress }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const { count, progress } = useActiveDownloadsSummary();
  const iconSize = count > 0 ? RING_ICON_SIZE : IDLE_ICON_SIZE;

  const handlePress = () => {
    Feedback.navigate();
    onPress();
  };

  return (
    <View>
      <HeaderGlassButton edge="trailing">
        <Pressable
          onPress={handlePress}
          style={({ pressed }) => [
            headerGlassButtonFill,
            pressed && pressedOpacity,
          ]}
          hitSlop={15}
          accessibilityRole="button"
          accessibilityLabel={downloadsLabel(count)}
          testID="downloads-header-button"
        >
          {count > 0 && (
            <Svg
              width={RING_SIZE}
              height={RING_SIZE}
              style={styles.ring}
              testID="downloads-progress-ring"
            >
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke={theme.bg.tile}
                strokeWidth={RING_STROKE}
              />
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke={theme.bg.main}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
              />
            </Svg>
          )}
          <DownloadArrowIcon
            width={iconSize}
            height={iconSize}
            color={theme.text.primary}
          />
        </Pressable>
      </HeaderGlassButton>
      {count > 0 && (
        <View
          style={styles.badge}
          pointerEvents="none"
          testID="downloads-count-badge"
        >
          <Text style={styles.badgeText} allowFontScaling={false}>
            {count}
          </Text>
        </View>
      )}
    </View>
  );
};

export default DownloadsHeaderButton;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    ring: {
      position: 'absolute',
      top: RING_INSET,
      left: RING_INSET,
    },
    badge: {
      position: 'absolute',
      top: space.half,
      right: HEADER_EDGE_PX + space.half,
      minWidth: BADGE_SIZE,
      height: BADGE_SIZE,
      paddingHorizontal: space.one,
      borderRadius: radius.full,
      borderWidth: BADGE_BORDER,
      borderColor: theme.bg.softPrimary,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.main,
    },
    badgeText: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xxs,
      lineHeight: fontSizes.xxs + 3,
      color: theme.text.onBrand,
    },
  });
