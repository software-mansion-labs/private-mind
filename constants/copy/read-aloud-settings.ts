import type { ReadAloudQualityChoice } from '../read-aloud';

export const SETTINGS_AUDIO_GROUP_TITLE = 'Audio';
export const SETTINGS_VOICE_ROW_LABEL = 'Voice';
export const settingsVoiceRowAccessibilityLabel = (language: string): string =>
  `Voice, ${language}`;

export const READ_ALOUD_SETTINGS_TITLE = 'Voice';
export const READ_ALOUD_SETTINGS_VOICE_SECTION = 'Voice';
export const READ_ALOUD_SETTINGS_LANGUAGE_LABEL = 'Language';
export const READ_ALOUD_SETTINGS_PLAYBACK_SECTION = 'Playback';
export const READ_ALOUD_SETTINGS_SPEED_LABEL = 'Speed';
export const READ_ALOUD_SETTINGS_AUTOPLAY_LABEL = 'Autoplay new answers';
export const READ_ALOUD_SETTINGS_USE_ANYWAY_LABEL = 'Use on this phone anyway';
export const READ_ALOUD_SETTINGS_ADVANCED_SECTION = 'Advanced';
export const READ_ALOUD_SETTINGS_QUALITY_LABEL = 'Quality';
export const READ_ALOUD_SETTINGS_STORAGE_SECTION = 'Storage';
export const READ_ALOUD_SETTINGS_REMOVE_MODEL_LABEL = 'Remove voice model';
export const READ_ALOUD_SETTINGS_MODEL_NOT_DOWNLOADED = 'Not downloaded';
export const READ_ALOUD_LANGUAGE_SHEET_TITLE = 'Language';

export const readAloudSpeedCopy = (speed: number): string => `${speed}×`;
export const readAloudSpeedAccessibilityLabel = (speed: string): string =>
  `Speed: ${speed}`;
export const readAloudQualityAccessibilityLabel = (quality: string): string =>
  `Quality: ${quality}`;
export const readAloudLanguageAccessibilityLabel = (language: string): string =>
  `Language: ${language}`;

export const READ_ALOUD_QUALITY_OPTION_LABELS: Record<
  ReadAloudQualityChoice,
  string
> = {
  auto: 'Auto',
  fast: 'Fast',
  balanced: 'Balanced',
  best: 'Best',
};

export const readAloudDeleteVoiceTitle = (name: string): string =>
  `Delete ${name}?`;
export const READ_ALOUD_DELETE_VOICE_MESSAGE =
  'This voice is removed from this device.';
export const READ_ALOUD_DELETE_VOICE_CONFIRM_LABEL = 'Delete';
export const READ_ALOUD_VOICE_DELETED_TOAST = 'Voice deleted';

export const READ_ALOUD_REMOVE_MODEL_TITLE = 'Remove the voice model?';
export const READ_ALOUD_REMOVE_MODEL_MESSAGE =
  'Listening downloads it again when needed. Voices you created are kept.';
export const READ_ALOUD_REMOVE_MODEL_CONFIRM_LABEL = 'Remove';
export const READ_ALOUD_MODEL_REMOVED_TOAST = 'Voice model removed';
export const READ_ALOUD_MODEL_REMOVE_FAILED_TOAST =
  'Could not remove the voice model. Try again.';

export const VOICE_TILE_PLAY_PREVIEW_HINT =
  'Selects this voice and plays a short sample';
export const VOICE_TILE_STOP_PREVIEW_HINT = 'Stops the sample';
export const VOICE_TILE_CREATE_LABEL = 'Create a voice';
export const VOICE_TILE_CREATE_ACCESSIBILITY_LABEL =
  'Create a voice from your own recording';
export const voiceTileDeleteActionLabel = (label: string): string =>
  `Delete ${label}`;
export const voiceTileDownloadPercentCopy = (percent: number): string =>
  `${percent}%`;

export const VOICE_STYLE_LABELS: Record<string, string> = {
  standard: '',
  narrator: 'Narrator',
  whisper: 'Whisper',
  angry: 'Intense',
  expressive: 'Expressive',
};
