import React, { RefObject, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BottomSheetFlatList,
  BottomSheetModal,
  BottomSheetTextInput,
} from '@gorhom/bottom-sheet';
import BackDismissibleSheetModal from './BackDismissibleSheetModal';
import { SearchFieldIcon, SearchFieldSurface } from '../SearchField';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useSettingsStore } from '../../store/settingsStore';
import {
  dictationLanguageName,
  filterDictationLanguages,
} from '../../constants/dictation-languages';
import {
  type DictationLanguagePreference,
  PHONE_LANGUAGE,
  phoneDictationLanguage,
} from '../../utils/dictationLanguage';
import {
  radius,
  space,
  stroke,
  textStyles,
} from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { pressedOpacity } from '../../styles/pressable';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { TEXT_SELECTION, Theme } from '../../styles/colors';
import CheckIcon from '../../assets/icons/check.svg';

const SNAP_POINTS = ['90%'];
const CHECK_SIZE = 20;
export const DICTATION_LANGUAGE_SHEET_TITLE = 'Language';

interface LanguageChoice {
  value: DictationLanguagePreference;
  label: string;
  detail?: string;
}

const choiceKey = (choice: LanguageChoice) => choice.value;

interface Props {
  bottomSheetModalRef: RefObject<BottomSheetModal | null>;
  onSelect: (language: DictationLanguagePreference) => void;
}

const DictationLanguageSheet = ({ bottomSheetModalRef, onSelect }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const chosen = useSettingsStore((state) => state.dictationLanguage);
  const [query, setQuery] = useState('');
  const phoneLanguage = useMemo(phoneDictationLanguage, []);

  const choices = useMemo<LanguageChoice[]>(() => {
    const matches = filterDictationLanguages(query);
    const others = matches
      .filter(({ code }) => code !== phoneLanguage)
      .map(({ code, name }) => ({ value: code, label: name }));
    if (!matches.some(({ code }) => code === phoneLanguage)) return others;
    const phoneChoice: LanguageChoice = {
      value: PHONE_LANGUAGE,
      label: dictationLanguageName(phoneLanguage),
      detail: 'Phone language',
    };
    return [phoneChoice, ...others];
  }, [query, phoneLanguage]);

  const isChosen = (choice: LanguageChoice) =>
    choice.value === chosen ||
    (choice.value === PHONE_LANGUAGE && chosen === phoneLanguage);

  const handleDismiss = () => setQuery('');

  const lastIndex = choices.length - 1;

  const renderChoice = ({
    item,
    index,
  }: {
    item: LanguageChoice;
    index: number;
  }) => {
    const checked = isChosen(item);
    const handlePress = () => onSelect(item.value);
    return (
      <Pressable
        onPress={handlePress}
        accessibilityRole="radio"
        accessibilityState={{ checked }}
        accessibilityLabel={
          item.detail ? `${item.label}, ${item.detail}` : item.label
        }
        testID={`dictation-language-${item.value}`}
        style={({ pressed }) => [
          styles.row,
          index === 0 && styles.firstRow,
          index === lastIndex && styles.lastRow,
          pressed && pressedOpacity,
        ]}
      >
        <Text
          style={styles.rowLabel}
          numberOfLines={1}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {item.label}
        </Text>
        {item.detail ? (
          <Text
            style={styles.rowDetail}
            numberOfLines={1}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {item.detail}
          </Text>
        ) : null}
        <View style={styles.checkSlot}>
          {checked && (
            <CheckIcon
              width={CHECK_SIZE}
              height={CHECK_SIZE}
              style={styles.check}
              testID={`dictation-language-${item.value}-check`}
            />
          )}
        </View>
      </Pressable>
    );
  };

  const renderSeparator = () => (
    <View style={styles.separatorTrack}>
      <View style={styles.separator} />
    </View>
  );

  return (
    <BackDismissibleSheetModal
      ref={bottomSheetModalRef}
      snapPoints={SNAP_POINTS}
      enableDynamicSizing={false}
      keyboardBehavior={Platform.OS === 'ios' ? 'interactive' : 'fillParent'}
      keyboardBlurBehavior="restore"
      onDismiss={handleDismiss}
    >
      <View style={styles.content} testID="dictation-language-sheet">
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {DICTATION_LANGUAGE_SHEET_TITLE}
          </Text>
          <SearchFieldSurface>
            <SearchFieldIcon />
            <BottomSheetTextInput
              {...TEXT_SELECTION}
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Search languages"
              placeholderTextColor={theme.text.defaultTertiary}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              returnKeyType="search"
              accessibilityLabel="Search languages"
              testID="dictation-language-search"
            />
          </SearchFieldSurface>
        </View>
        <BottomSheetFlatList
          data={choices}
          keyExtractor={choiceKey}
          renderItem={renderChoice}
          ItemSeparatorComponent={renderSeparator}
          keyboardShouldPersistTaps="handled"
          accessibilityRole="radiogroup"
          accessibilityLabel={DICTATION_LANGUAGE_SHEET_TITLE}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>No language matches “{query}”.</Text>
          }
        />
      </View>
    </BackDismissibleSheetModal>
  );
};

export default DictationLanguageSheet;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    content: {
      flex: 1,
      backgroundColor: theme.bg.sheet,
    },
    header: {
      gap: space.four,
      paddingTop: space.four,
      paddingHorizontal: space.four,
      paddingBottom: space.two,
    },
    title: {
      ...textStyles.titleSheet,
      textAlign: 'center',
      color: theme.text.primary,
    },
    input: {
      flex: 1,
      paddingVertical: space.twoHalf,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    list: {
      paddingTop: space.two,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
      padding: space.four,
      backgroundColor: theme.bg.softTertiary,
    },
    firstRow: {
      borderTopLeftRadius: radius.eighteen,
      borderTopRightRadius: radius.eighteen,
    },
    lastRow: {
      borderBottomLeftRadius: radius.eighteen,
      borderBottomRightRadius: radius.eighteen,
    },
    rowLabel: {
      ...textStyles.bodyPrimaryMedium,
      flex: 1,
      color: theme.text.primary,
    },
    rowDetail: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
    },
    separatorTrack: {
      backgroundColor: theme.bg.softTertiary,
    },
    separator: {
      height: stroke.soft,
      marginHorizontal: space.four,
      backgroundColor: theme.border.popover,
    },
    checkSlot: {
      width: CHECK_SIZE,
      alignItems: 'center',
    },
    check: {
      color: theme.text.accent,
    },
    empty: {
      ...textStyles.bodySecondaryRegular,
      padding: space.four,
      color: theme.text.defaultTertiary,
    },
  });
