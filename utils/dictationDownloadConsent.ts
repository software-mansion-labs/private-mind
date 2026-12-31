import { Alert } from 'react-native';
import type { WhisperLanguage } from 'react-native-executorch';
import { dictationLanguageName } from '../constants/dictation-languages';
import { whisperDownloadSizeLabel } from './sttModelFiles';

export type DictationDownloadChoice = 'download' | 'english' | 'cancel';

export type DictationDownloadAskedFrom = 'dictation' | 'settings';

const SETTINGS_HINT: Record<DictationDownloadAskedFrom, string> = {
  dictation: ' You can change the dictation language in Settings.',
  settings: '',
};

export const multilingualDownloadMessage = (
  language: WhisperLanguage,
  askedFrom: DictationDownloadAskedFrom
) =>
  `Dictating in ${dictationLanguageName(language)} needs the multilingual speech model, a one-time ${whisperDownloadSizeLabel('multilingual')} download.${SETTINGS_HINT[askedFrom]}`;

export const askToDownloadMultilingualModel = (
  language: WhisperLanguage,
  askedFrom: DictationDownloadAskedFrom
): Promise<DictationDownloadChoice> =>
  new Promise((resolve) => {
    const englishButton = {
      text: 'Use English',
      onPress: () => resolve('english'),
    };
    Alert.alert(
      `Dictate in ${dictationLanguageName(language)}?`,
      multilingualDownloadMessage(language, askedFrom),
      [
        ...(askedFrom === 'dictation' ? [englishButton] : []),
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => resolve('cancel'),
        },
        {
          text: `Download ${whisperDownloadSizeLabel('multilingual')}`,
          onPress: () => resolve('download'),
        },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') }
    );
  });
