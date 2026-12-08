import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { toolIconFor } from './toolIcons';

const BADGE_SIZE = 32;
const GLYPH_SIZE = 16;

interface Props {
  toolName?: string;
}

const ToolIcon = ({ toolName }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const Icon = toolIconFor(toolName);
  return (
    <View style={styles.badge}>
      <Icon width={GLYPH_SIZE} height={GLYPH_SIZE} style={styles.glyph} />
    </View>
  );
};

export default memo(ToolIcon);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    badge: {
      width: BADGE_SIZE,
      height: BADGE_SIZE,
      borderRadius: BADGE_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.accentSoft,
    },
    glyph: {
      color: theme.text.accent,
    },
  });
