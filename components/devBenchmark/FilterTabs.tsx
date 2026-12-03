import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

export type ResultsFilter = 'all' | 'failures' | 'reverb';

interface Props {
  filter: ResultsFilter;
  failureCount: number;
  showReverb: boolean;
  onChange: (filter: ResultsFilter) => void;
}

const FILTER_LABELS: Record<ResultsFilter, string> = {
  all: 'All',
  failures: 'Failures',
  reverb: 'Reverb',
};

const TAB_HEIGHT = 40;

export const FilterTabs = ({
  filter,
  failureCount,
  showReverb,
  onChange,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const filters: ResultsFilter[] = showReverb
    ? ['all', 'failures', 'reverb']
    : ['all', 'failures'];

  const renderTab = (option: ResultsFilter) => {
    const handlePress = () => onChange(option);
    const selected = filter === option;
    const label =
      option === 'failures'
        ? `${FILTER_LABELS[option]} (${failureCount})`
        : FILTER_LABELS[option];
    return (
      <Pressable
        key={option}
        testID={`dev-benchmark-filter-${option}`}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        onPress={handlePress}
        style={({ pressed }) => [
          styles.tab,
          selected && styles.tabSelected,
          pressed && pressedOpacity,
        ]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.text, selected && styles.textSelected]}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View accessibilityRole="tablist" style={styles.container}>
      {filters.map(renderTab)}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      gap: space.two,
    },
    tab: {
      flex: 1,
      height: TAB_HEIGHT,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.softSecondary,
    },
    tabSelected: {
      backgroundColor: theme.bg.main,
    },
    text: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    textSelected: {
      color: theme.text.onBrand,
    },
  });
