import React, { Fragment, RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type { ReverbLanguage } from 'react-native-executorch';
import BackDismissibleSheetModal from './BackDismissibleSheetModal';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { readAloudLanguageLabel } from '../../utils/readAloudVoices';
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
import { READ_ALOUD_LANGUAGES } from '../../constants/read-aloud';
import CheckIcon from '../../assets/icons/check.svg';

const CHECK_ICON_SIZE = 20;

interface Props {
  bottomSheetModalRef: RefObject<BottomSheetModal | null>;
  language: ReverbLanguage;
  onSelect: (language: ReverbLanguage) => void;
}

const ReadAloudLanguageSheet = ({
  bottomSheetModalRef,
  language,
  onSelect,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);

  const handleChange = (index: number) => {
    if (index >= 0) Feedback.sheetOpen();
  };

  const renderLanguage = (option: ReverbLanguage, index: number) => {
    const selected = option === language;
    const handleSelect = () => {
      onSelect(option);
      bottomSheetModalRef.current?.dismiss();
    };
    return (
      <Fragment key={option}>
        {index > 0 && <View style={styles.separator} />}
        <Pressable
          onPress={handleSelect}
          accessibilityRole="radio"
          accessibilityState={{ selected, checked: selected }}
          testID={`read-aloud-language-${option}`}
          style={({ pressed }) => [styles.row, pressed && pressedOpacity]}
        >
          <Text
            style={styles.rowLabel}
            numberOfLines={1}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {readAloudLanguageLabel(option)}
          </Text>
          {selected && (
            <CheckIcon
              width={CHECK_ICON_SIZE}
              height={CHECK_ICON_SIZE}
              style={styles.check}
              testID="read-aloud-language-check"
            />
          )}
        </Pressable>
      </Fragment>
    );
  };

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
          Language
        </Text>
        <View style={styles.group}>
          {READ_ALOUD_LANGUAGES.map(renderLanguage)}
        </View>
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
};

export default ReadAloudLanguageSheet;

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
  });
