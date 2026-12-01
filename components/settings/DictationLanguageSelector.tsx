import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useSettingsStore } from '../../store/settingsStore';
import {
  DICTATION_LANGUAGE_LABEL,
  dictationLanguageName,
  filterDictationLanguages,
} from '../../constants/dictation-languages';
import {
  type DictationLanguagePreference,
  PHONE_LANGUAGE,
  phoneDictationLanguage,
} from '../../utils/dictationLanguage';
import { pickDictationLanguage } from '../../utils/chooseDictationLanguage';
import { Feedback } from '../../utils/Feedback';
import { space, textStyles } from '../../constants/design-system';
import { Theme } from '../../styles/colors';
import { SettingsRow } from './SettingsRow';
import SettingsRowGroup from './SettingsRowGroup';
import SectionHeader from '../model-hub/SectionHeader';
import SearchField from '../SearchField';
import CheckIcon from '../../assets/icons/check.svg';

const CHECK_SIZE = 20;

interface LanguageChoice {
  value: DictationLanguagePreference;
  label: string;
  detail?: string;
}

export const DictationLanguageSelector = () => {
  const { styles } = useThemedStyles(createStyles);
  const chosen = useSettingsStore((state) => state.dictationLanguage);
  const [query, setQuery] = useState('');
  const phoneLanguage = useMemo(phoneDictationLanguage, []);
  const languages = useMemo(() => filterDictationLanguages(query), [query]);

  const phoneChoice: LanguageChoice = {
    value: PHONE_LANGUAGE,
    label: 'Phone language',
    detail: dictationLanguageName(phoneLanguage),
  };
  const languageChoices: LanguageChoice[] = languages.map(({ code, name }) => ({
    value: code,
    label: name,
  }));

  const handleSelect = async (next: DictationLanguagePreference) => {
    if (next === chosen) return;
    if (await pickDictationLanguage(next)) Feedback.toggleOn();
  };

  const renderChoice = (choice: LanguageChoice) => {
    const checked = choice.value === chosen;
    const handlePress = () => handleSelect(choice.value);
    return (
      <SettingsRow
        key={choice.value}
        label={choice.label}
        value={choice.detail}
        onPress={handlePress}
        accessibilityRole="radio"
        accessibilityState={{ checked }}
        accessibilityLabel={
          choice.detail ? `${choice.label}, ${choice.detail}` : choice.label
        }
        testID={`dictation-language-${choice.value}`}
        accessory={
          <View style={styles.checkSlot}>
            {checked && (
              <CheckIcon
                width={CHECK_SIZE}
                height={CHECK_SIZE}
                style={styles.check}
                testID={`dictation-language-${choice.value}-check`}
              />
            )}
          </View>
        }
      />
    );
  };

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={DICTATION_LANGUAGE_LABEL}
      style={styles.group}
      testID="dictation-language-group"
    >
      <SettingsRowGroup separatorInset={0}>
        {renderChoice(phoneChoice)}
      </SettingsRowGroup>
      <View style={styles.section}>
        <SectionHeader title="Languages" />
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search languages"
          accessibilityLabel="Search languages"
          testID="dictation-language-search"
        />
        {languageChoices.length > 0 ? (
          <SettingsRowGroup separatorInset={0}>
            {languageChoices.map(renderChoice)}
          </SettingsRowGroup>
        ) : (
          <Text style={styles.empty}>No language matches “{query}”.</Text>
        )}
      </View>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    group: {
      gap: space.six,
    },
    section: {
      gap: space.two,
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
      paddingHorizontal: space.one,
      color: theme.text.defaultTertiary,
    },
  });
