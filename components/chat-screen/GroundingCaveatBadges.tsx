import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import InfoIcon from '../../assets/icons/info-circle.svg';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { type GroundingCaveatKind } from '../../database/chatRepository';
import { GROUNDING_CAVEAT_COPY } from '../../constants/web-copy';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

const CAVEAT_PRIORITY: GroundingCaveatKind[] = [
  'conversion',
  'trend',
  'figure',
];

export const leadingCaveat = (
  caveats: GroundingCaveatKind[] | undefined
): GroundingCaveatKind | null =>
  CAVEAT_PRIORITY.find((kind) => caveats?.includes(kind)) ?? null;

interface Props {
  caveats?: GroundingCaveatKind[];
}

const GroundingCaveatBadges = ({ caveats }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const kind = leadingCaveat(caveats);
  if (!kind || !__DEV__) return null;

  return (
    <View style={styles.container}>
      <View style={styles.note}>
        <InfoIcon width={12} height={12} style={styles.icon} />
        <Text style={styles.text} maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}>
          {GROUNDING_CAVEAT_COPY[kind]}
        </Text>
      </View>
    </View>
  );
};

export default GroundingCaveatBadges;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 6,
    },
    note: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
      flexShrink: 1,
      paddingVertical: space.one,
      paddingLeft: space.two,
      paddingRight: space.twoHalf,
      borderRadius: radius.full,
      backgroundColor: theme.bg.softTertiary,
    },
    icon: {
      color: theme.text.defaultTertiary,
    },
    text: {
      flexShrink: 1,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      fontFamily: fontFamily.regular,
      color: theme.text.defaultTertiary,
    },
  });
