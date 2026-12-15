import React, { RefObject } from 'react';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import type { ReverbLanguage } from 'react-native-executorch';
import OptionListSheet from './OptionListSheet';
import { readAloudLanguageLabel } from '../../utils/read-aloud/readAloudVoices';
import { READ_ALOUD_LANGUAGES } from '../../constants/read-aloud';
import { READ_ALOUD_LANGUAGE_SHEET_TITLE } from '../../constants/copy/read-aloud-settings';

const LANGUAGE_OPTIONS = READ_ALOUD_LANGUAGES.map((language) => ({
  value: language,
  label: readAloudLanguageLabel(language),
}));

interface Props {
  bottomSheetModalRef: RefObject<BottomSheetModal | null>;
  language: ReverbLanguage;
  onSelect: (language: ReverbLanguage) => void;
}

const ReadAloudLanguageSheet = ({
  bottomSheetModalRef,
  language,
  onSelect,
}: Props) => (
  <OptionListSheet
    bottomSheetModalRef={bottomSheetModalRef}
    title={READ_ALOUD_LANGUAGE_SHEET_TITLE}
    options={LANGUAGE_OPTIONS}
    value={language}
    onSelect={onSelect}
    testIDPrefix="read-aloud-language"
  />
);

export default ReadAloudLanguageSheet;
