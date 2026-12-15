import { MAX_VOICE_CLIP_SECONDS, VOICE_FILE_MAX_BYTES } from '../read-aloud';

const BYTES_PER_MEGABYTE = 1024 * 1024;

export const CUSTOM_VOICE_SCREEN_TITLE = 'Create a voice';
export const CUSTOM_VOICE_NAME_SECTION = 'Name';
export const CUSTOM_VOICE_NAME_LABEL = 'Name of the voice';
export const CUSTOM_VOICE_LANGUAGE_LABEL = 'Language';
export const CUSTOM_VOICE_SAMPLE_SECTION = 'Sample';
export const CUSTOM_VOICE_CONSENT_LABEL = 'I have the right to use this voice';
export const CUSTOM_VOICE_CREATE_BUTTON = 'Create voice';
export const customVoiceDownloadNoteCopy = (size: string) =>
  `Creating your first voice downloads ${size} once.`;
export const CUSTOM_VOICE_CANCEL_BUTTON = 'Cancel';
export const CUSTOM_VOICE_RECORDING_LABEL = 'Recording';

export const CUSTOM_VOICE_TAP_TO_RECORD = 'Tap to record';
export const CUSTOM_VOICE_RECORD_HINT =
  'Talk in your own words for a few seconds, in a quiet place.';
export const CUSTOM_VOICE_PROMPT_INTRO =
  'Talk for a few seconds in your own words. Not sure what to say? Try:';
export const CUSTOM_VOICE_STOP_HINT = 'Tap to stop when you finish.';
export const CUSTOM_VOICE_RECORD_LABEL = 'Record';
export const CUSTOM_VOICE_STOP_RECORDING_LABEL = 'Stop recording';
export const CUSTOM_VOICE_CHOOSE_FILE_LABEL = 'Choose audio file';
export const customVoiceRecordedSecondsCopy = (
  recorded: number,
  max: number
): string => `${recorded} of ${max} seconds`;

export const CUSTOM_VOICE_REMOVE_SAMPLE_LABEL = 'Remove sample';
export const CUSTOM_VOICE_REMOVE_SAMPLE_HINT =
  'Record again or choose another file';
export const customVoiceSampleSummary = (
  label: string,
  seconds: number
): string => `${label} · ${seconds} s`;
export const customVoiceSampleAccessibilityLabel = (summary: string): string =>
  `Sample: ${summary}`;

export const customVoiceDownloadingCopy = (percent: number): string =>
  `Downloading voice files… ${percent}%`;
export const CUSTOM_VOICE_CHECKING_COPY = 'Checking the recording…';
export const CUSTOM_VOICE_CREATING_COPY = 'Creating your voice…';
export const CUSTOM_VOICE_FILES_LABEL = 'Voice creation';

export const customVoiceReadyToast = (name: string): string =>
  `${name} is ready`;
export const CUSTOM_VOICE_FILE_UNREADABLE_MESSAGE = 'Could not read this file.';
export const CUSTOM_VOICE_RECORDING_FAILED_MESSAGE =
  'Recording failed. Try again.';
export const customVoiceRecorderFailureMessage = (detail: string): string =>
  `Recording failed: ${detail}`;
export const CUSTOM_VOICE_DELETE_FAILED_TOAST =
  'Could not delete the voice. Try again.';
export const CUSTOM_VOICE_MISSING_MESSAGE =
  'This saved voice no longer exists.';
export const CUSTOM_VOICE_DAMAGED_MESSAGE = 'The saved voice is damaged.';
export const VOICE_TRANSCRIBER_DOWNLOAD_INCOMPLETE_MESSAGE =
  'The voice check model download did not finish.';

export const VOICE_CREATION_FAILED_MESSAGE =
  'Could not create the voice. Try again.';
export const VOICE_NOT_UNDERSTOOD_MESSAGE =
  'Could not understand the recording. Try again in a quiet place.';
export const VOICE_SAMPLE_TOO_SHORT_MESSAGE =
  'Say a little more: a few sentences in your own words.';

export const MICROPHONE_DENIED_MESSAGE =
  'Allow microphone access to record your voice.';
export const VOICE_FILE_TOO_LARGE_MESSAGE = `This file is too large. Choose one under ${VOICE_FILE_MAX_BYTES / BYTES_PER_MEGABYTE} MB.`;
export const VOICE_RECORDING_TOO_LITTLE_SPEECH_MESSAGE =
  'We heard almost no speech. Talk for a few seconds in your own words, close to the microphone.';
export const VOICE_FILE_TOO_LITTLE_SPEECH_MESSAGE =
  'This audio has almost no speech. Choose a clip where you talk for a few seconds.';
export const VOICE_CLIP_EMPTY_MESSAGE = 'The audio has no sound to use.';
export const VOICE_RECORDING_CUT_MESSAGE =
  'Pause briefly before and after you speak, then try again.';
export const VOICE_FILE_TOO_LONG_MESSAGE = `Choose audio where you speak for under ${MAX_VOICE_CLIP_SECONDS} seconds at a time.`;
export const VOICE_CLIP_SILENT_MESSAGE =
  'The audio is silent or too quiet. Record closer to the microphone, or choose another file.';
