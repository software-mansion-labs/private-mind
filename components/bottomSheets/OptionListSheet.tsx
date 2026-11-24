import React, { Fragment, RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import BackDismissibleSheetModal from './BackDismissibleSheetModal';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Feedback } from '../../utils/Feedback';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import {
  radius,
  space,
  stroke,
  textStyles,
} from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import CheckIcon from '../../assets/icons/check.svg';

const CHECK_ICON_SIZE = 20;
const SEGMENT_HEIGHT = 48;
const SEGMENT_MIN_FONT_SCALE = 0.8;

export interface SheetOption<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  bottomSheetModalRef: RefObject<BottomSheetModal | null>;
  title: string;
  options: readonly SheetOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  testIDPrefix: string;
  layout?: 'list' | 'row';
}

const OptionListSheet = <T extends string>({
  bottomSheetModalRef,
  title,
  options,
  value,
  onSelect,
  testIDPrefix,
  layout = 'list',
}: Props<T>) => {
  const { styles } = useThemedStyles(createStyles);

  const handleChange = (index: number) => {
    if (index >= 0) Feedback.sheetOpen();
  };

  const renderOption = (option: SheetOption<T>, index: number) => {
    const selected = option.value === value;
    const handleSelect = () => {
      onSelect(option.value);
      bottomSheetModalRef.current?.dismiss();
    };
    return (
      <Fragment key={option.value}>
        {index > 0 && <View style={styles.separator} />}
        <Pressable
          onPress={handleSelect}
          accessibilityRole="radio"
          accessibilityState={{ selected, checked: selected }}
          testID={`${testIDPrefix}-${option.value}`}
          style={({ pressed }) => [styles.row, pressed && pressedOpacity]}
        >
          <Text
            style={styles.rowLabel}
            numberOfLines={1}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {option.label}
          </Text>
          {selected && (
            <CheckIcon
              width={CHECK_ICON_SIZE}
              height={CHECK_ICON_SIZE}
              style={styles.check}
              testID={`${testIDPrefix}-check`}
            />
          )}
        </Pressable>
      </Fragment>
    );
  };

  const renderSegment = (option: SheetOption<T>) => {
    const selected = option.value === value;
    const handleSelect = () => {
      onSelect(option.value);
      bottomSheetModalRef.current?.dismiss();
    };
    return (
      <Pressable
        key={option.value}
        onPress={handleSelect}
        accessibilityRole="radio"
        accessibilityLabel={option.label}
        accessibilityState={{ selected, checked: selected }}
        testID={`${testIDPrefix}-${option.value}`}
        style={({ pressed }) => [
          styles.segment,
          selected && styles.segmentSelected,
          pressed && pressedOpacity,
        ]}
      >
        <Text
          style={[styles.segmentLabel, selected && styles.segmentLabelSelected]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={SEGMENT_MIN_FONT_SCALE}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {option.label}
        </Text>
      </Pressable>
    );
  };

  const choices =
    layout === 'row' ? (
      <View style={styles.segments}>{options.map(renderSegment)}</View>
    ) : (
      <View style={styles.group}>{options.map(renderOption)}</View>
    );

  return (
    <BackDismissibleSheetModal
      ref={bottomSheetModalRef}
      enableDynamicSizing
      onChange={handleChange}
    >
      <BottomSheetScrollView contentContainerStyle={styles.sheet}>
        <Text
          style={styles.title}
          accessibilityRole="header"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {title}
        </Text>
        <View style={styles.group}>{options.map(renderOption)}</View>
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
};

export default OptionListSheet;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    sheet: {
      paddingTop: space.four,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
      gap: space.four,
      backgroundColor: theme.bg.sheet,
    },
    title: {
      ...textStyles.titleSheet,
      textAlign: 'center',
      color: theme.text.primary,
    },
    group: {
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
      overflow: 'hidden',
    },
    separator: {
      height: stroke.soft,
      marginLeft: space.four,
      backgroundColor: theme.border.popover,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
      padding: space.four,
    },
    rowLabel: {
      ...textStyles.bodyPrimaryMedium,
      flex: 1,
      color: theme.text.primary,
    },
    check: {
      color: theme.text.accent,
    },
    segments: {
      flexDirection: 'row',
      gap: space.two,
    },
    segment: {
      flex: 1,
      paddingHorizontal: space.one,
      minHeight: SEGMENT_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.twelve,
      borderWidth: stroke.strong,
      borderColor: 'transparent',
      backgroundColor: theme.bg.softTertiary,
    },
    segmentSelected: {
      borderColor: theme.text.accent,
      backgroundColor: theme.bg.accentSoft,
    },
    segmentLabel: {
      ...textStyles.bodyPrimaryMedium,
      color: theme.text.primary,
    },
    segmentLabelSelected: {
      color: theme.text.accent,
    },
  });
