import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SvgComponent } from '../../utils/SvgComponent';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';

export const STEP_ICON_SIZE = 18;

interface Props {
  icon: SvgComponent;
  iconWidth: number;
  iconHeight: number;
}

const StepIcon = ({ icon: Icon, iconWidth, iconHeight }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.circle}>
      <Icon width={iconWidth} height={iconHeight} style={styles.icon} />
    </View>
  );
};

export default memo(StepIcon);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    circle: {
      width: STEP_ICON_SIZE,
      height: STEP_ICON_SIZE,
      borderRadius: STEP_ICON_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.accentSoft,
    },
    icon: {
      color: theme.text.accent,
    },
  });
