import React, { useCallback } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { openExternalUrl } from '../../utils/web/openExternalUrl';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { type SourceDocument } from '../../database/chatRepository';
import WebFavicon from './WebFavicon';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import ArrowUpRightIcon from '../../assets/icons/arrow-up-right.svg';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

interface Props {
  source?: SourceDocument;
}

const DominantSourceBadge = ({ source }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  const handlePress = useCallback(() => {
    openExternalUrl(source?.url);
  }, [source?.url]);

  if (!source) return null;

  return (
    <Pressable
      style={({ pressed }) => [styles.badge, pressed && pressedOpacity]}
      onPress={handlePress}
      disabled={!source.url}
      hitSlop={4}
      accessibilityRole={source.url ? 'button' : undefined}
      testID="dominant-source-badge"
    >
      {source.url ? (
        <WebFavicon url={source.url} size={14} />
      ) : (
        <View style={styles.dot} />
      )}
      <Text
        style={styles.text}
        numberOfLines={1}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        Source: {source.name}
      </Text>
      {source.url ? (
        <ArrowUpRightIcon width={11} height={11} style={styles.arrow} />
      ) : null}
    </Pressable>
  );
};

export default DominantSourceBadge;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      marginTop: 6,
      paddingVertical: space.one,
      paddingLeft: space.one + space.half,
      paddingRight: space.twoHalf,
      borderRadius: radius.full,
      backgroundColor: theme.bg.accentSoft,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.text.defaultSecondary,
    },
    text: {
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
      flexShrink: 1,
    },
    arrow: {
      color: theme.text.defaultSecondary,
    },
  });
