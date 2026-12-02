import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SettingsRow } from '../SettingsRow';
import SettingsRowGroup from '../SettingsRowGroup';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { formatPlaybackClock } from '../../../utils/read-aloud/readAloudProgress';
import { Theme } from '../../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../../styles/fontStyles';
import { DIMMED_OPACITY, pressedOpacity } from '../../../styles/pressable';
import { radius, space, stroke } from '../../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';
import { MAX_VOICE_CLIP_SECONDS } from '../../../constants/read-aloud';
import {
  CUSTOM_VOICE_CHOOSE_FILE_LABEL,
  CUSTOM_VOICE_PROMPT_INTRO,
  CUSTOM_VOICE_RECORD_HINT,
  CUSTOM_VOICE_RECORD_LABEL,
  CUSTOM_VOICE_STOP_HINT,
  CUSTOM_VOICE_STOP_RECORDING_LABEL,
  CUSTOM_VOICE_TAP_TO_RECORD,
  customVoiceRecordedSecondsCopy,
} from '../../../constants/copy/custom-voice';
import SoundwaveIcon from '../../../assets/icons/soundwave.svg';
import StopIcon from '../../../assets/icons/pause_icon.svg';
import UploadIcon from '../../../assets/icons/upload.svg';

const RECORD_BUTTON_SIZE = 56;
const RECORD_GLYPH_SIZE = 24;
const STOP_GLYPH_SIZE = 18;
const ROW_ICON_SIZE = 20;

interface Props {
  prompt: string;
  recording: boolean;
  recordedSeconds: number;
  busy: boolean;
  onRecordPress: () => void;
  onChooseFile: () => void;
}

export const CustomVoiceRecorder = ({
  prompt,
  recording,
  recordedSeconds,
  busy,
  onRecordPress,
  onChooseFile,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);

  const recordDisabled = !recording && busy;
  const recorderTitle = recording
    ? `${formatPlaybackClock(recordedSeconds)} / ${formatPlaybackClock(MAX_VOICE_CLIP_SECONDS)}`
    : CUSTOM_VOICE_TAP_TO_RECORD;
  const recorderHint = recording
    ? CUSTOM_VOICE_STOP_HINT
    : CUSTOM_VOICE_RECORD_HINT;
  const recordValue = recording
    ? {
        text: customVoiceRecordedSecondsCopy(
          Math.floor(recordedSeconds),
          MAX_VOICE_CLIP_SECONDS
        ),
      }
    : undefined;

  return (
    <SettingsRowGroup separatorInset={0}>
      <View style={styles.card}>
        <Text
          style={styles.intro}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {CUSTOM_VOICE_PROMPT_INTRO}
        </Text>
        <View style={styles.quote}>
          <Text
            style={styles.prompt}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {prompt}
          </Text>
        </View>
        <View style={styles.recorder}>
          <Pressable
            onPress={onRecordPress}
            disabled={recordDisabled}
            accessibilityRole="button"
            accessibilityLabel={
              recording
                ? CUSTOM_VOICE_STOP_RECORDING_LABEL
                : CUSTOM_VOICE_RECORD_LABEL
            }
            accessibilityHint={recorderHint}
            accessibilityValue={recordValue}
            accessibilityState={{ disabled: recordDisabled }}
            testID="custom-voice-record"
            style={({ pressed }) => [
              styles.recordButton,
              recording && styles.recordButtonActive,
              recordDisabled && styles.dimmed,
              pressed && pressedOpacity,
            ]}
          >
            {recording ? (
              <StopIcon
                width={STOP_GLYPH_SIZE}
                height={STOP_GLYPH_SIZE}
                style={styles.recordGlyph}
              />
            ) : (
              <SoundwaveIcon
                width={RECORD_GLYPH_SIZE}
                height={RECORD_GLYPH_SIZE}
                style={styles.recordGlyph}
              />
            )}
          </Pressable>
          <Text
            style={styles.recorderTitle}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {recorderTitle}
          </Text>
        </View>
      </View>
      <SettingsRow
        label={CUSTOM_VOICE_CHOOSE_FILE_LABEL}
        icon={
          <UploadIcon
            width={ROW_ICON_SIZE}
            height={ROW_ICON_SIZE}
            style={styles.rowIcon}
          />
        }
        onPress={onChooseFile}
        disabled={busy}
      />
    </SettingsRowGroup>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: space.four,
      gap: space.four,
    },
    intro: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.defaultTertiary,
    },
    quote: {
      paddingLeft: space.three,
      borderLeftWidth: stroke.strong,
      borderLeftColor: theme.text.accent,
    },
    prompt: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
    recorder: {
      alignItems: 'center',
      gap: space.two,
      paddingVertical: space.two,
    },
    recordButton: {
      width: RECORD_BUTTON_SIZE,
      height: RECORD_BUTTON_SIZE,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.main,
    },
    recordButtonActive: {
      backgroundColor: theme.bg.errorPrimary,
    },
    recordGlyph: {
      color: theme.text.onBrand,
    },
    recorderTitle: {
      textAlign: 'center',
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      fontVariant: ['tabular-nums'],
      color: theme.text.primary,
    },
    dimmed: {
      opacity: DIMMED_OPACITY,
    },
    rowIcon: {
      color: theme.text.primary,
    },
  });
