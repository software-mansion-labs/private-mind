import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import SettingsRowGroup from '../SettingsRowGroup';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import {
  sampleSummary,
  type Clip,
} from '../../../utils/read-aloud/custom-voice/customVoiceDraft';
import { Theme } from '../../../styles/colors';
import { fontFamily, fontSizes } from '../../../styles/fontStyles';
import { DIMMED_OPACITY, pressedOpacity } from '../../../styles/pressable';
import { space } from '../../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';
import {
  CUSTOM_VOICE_REMOVE_SAMPLE_HINT,
  CUSTOM_VOICE_REMOVE_SAMPLE_LABEL,
  customVoiceSampleAccessibilityLabel,
} from '../../../constants/copy/custom-voice';
import SoundwaveIcon from '../../../assets/icons/soundwave.svg';
import CloseIcon from '../../../assets/icons/close.svg';

const ROW_ICON_SIZE = 20;
const REMOVE_ICON_SIZE = 14;
const REMOVE_HIT_SLOP = 12;

interface Props {
  clip: Clip;
  busy: boolean;
  onRemove: () => void;
}

export const CustomVoiceSample = ({ clip, busy, onRemove }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const summary = sampleSummary(clip);

  return (
    <SettingsRowGroup separatorInset={0}>
      <View style={styles.sampleRow}>
        <View
          style={styles.sampleInfo}
          accessible
          accessibilityLabel={customVoiceSampleAccessibilityLabel(summary)}
        >
          <SoundwaveIcon
            width={ROW_ICON_SIZE}
            height={ROW_ICON_SIZE}
            style={styles.rowIcon}
          />
          <Text
            style={styles.sampleLabel}
            numberOfLines={1}
            ellipsizeMode="middle"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {summary}
          </Text>
        </View>
        <Pressable
          onPress={onRemove}
          disabled={busy}
          hitSlop={REMOVE_HIT_SLOP}
          accessibilityRole="button"
          accessibilityLabel={CUSTOM_VOICE_REMOVE_SAMPLE_LABEL}
          accessibilityHint={CUSTOM_VOICE_REMOVE_SAMPLE_HINT}
          accessibilityState={{ disabled: busy }}
          style={({ pressed }) => [
            styles.removeButton,
            busy && styles.dimmed,
            pressed && pressedOpacity,
          ]}
        >
          <CloseIcon
            width={REMOVE_ICON_SIZE}
            height={REMOVE_ICON_SIZE}
            style={styles.removeIcon}
          />
        </Pressable>
      </View>
    </SettingsRowGroup>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    dimmed: {
      opacity: DIMMED_OPACITY,
    },
    rowIcon: {
      color: theme.text.primary,
    },
    sampleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
      padding: space.four,
    },
    sampleInfo: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    sampleLabel: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    removeButton: {
      padding: space.one,
    },
    removeIcon: {
      color: theme.text.defaultTertiary,
    },
  });
