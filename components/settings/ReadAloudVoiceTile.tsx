import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import type { ReverbLanguage } from 'react-native-executorch';
import { LinearGradient } from 'expo-linear-gradient';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import { previewPlanFor } from '../../utils/read-aloud/readAloudVoices';
import { Feedback } from '../../utils/Feedback';
import { Theme, withAlpha } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space, stroke } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { READ_ALOUD_PREVIEW_SLOT } from '../../constants/read-aloud';
import {
  VOICE_TILE_CREATE_ACCESSIBILITY_LABEL,
  VOICE_TILE_CREATE_LABEL,
  VOICE_TILE_PLAY_PREVIEW_HINT,
  VOICE_TILE_STOP_PREVIEW_HINT,
  voiceTileDeleteActionLabel,
  voiceTileDownloadPercentCopy,
} from '../../constants/copy/read-aloud-settings';
import CheckIcon from '../../assets/icons/check.svg';
import PlusIcon from '../../assets/icons/plus.svg';
import SoundwaveIcon from '../../assets/icons/soundwave.svg';
import StopIcon from '../../assets/icons/pause_icon.svg';

export const VOICE_TILE_SIZE = 120;
export const VOICE_TILE_GAP = space.three;

const GLYPH_SIZE = 28;
const STOP_GLYPH_SIZE = 16;
const PLUS_GLYPH_SIZE = 20;
const CHECK_BADGE_SIZE = 20;
const CHECK_ICON_SIZE = 14;
const NAME_LINES = 2;
const PERCENT = 100;
const DELETE_ACTION = 'delete';
const GRADIENT_ALPHA = 0.16;
const GRADIENT_START = { x: 0, y: 0 };
const GRADIENT_END = { x: 1, y: 1 };

const ACTIVE_PREVIEW_PHASES: ReadAloudPhase[] = [
  'downloading',
  'preparing',
  'synthesizing',
  'speaking',
  'buffering',
  'paused',
];

interface Props {
  language: ReverbLanguage;
  voice: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  onDelete?: () => void;
}

export const ReadAloudVoiceTile = ({
  language,
  voice,
  label,
  selected,
  onSelect,
  onDelete,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const phase = useReadAloudStore((state) =>
    state.messageId === READ_ALOUD_PREVIEW_SLOT && state.voice === voice
      ? state.phase
      : 'idle'
  );
  const downloadProgress = useReadAloudStore((state) =>
    state.messageId === READ_ALOUD_PREVIEW_SLOT && state.voice === voice
      ? state.downloadProgress
      : 0
  );
  const toggle = useReadAloudStore((state) => state.toggle);
  const previewActive = ACTIVE_PREVIEW_PHASES.includes(phase);

  const handlePress = useCallback(() => {
    if (!selected) {
      Feedback.toggleOn();
      onSelect();
    }
    toggle(READ_ALOUD_PREVIEW_SLOT, previewPlanFor(language, voice));
  }, [selected, onSelect, toggle, language, voice]);

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === DELETE_ACTION) onDelete?.();
    },
    [onDelete]
  );

  const deleteActions = onDelete
    ? [{ name: DELETE_ACTION, label: voiceTileDeleteActionLabel(label) }]
    : undefined;
  const glyphColor = selected ? theme.text.accent : theme.text.primary;

  const renderGlyph = () => {
    switch (phase) {
      case 'downloading':
        return (
          <Text
            style={[styles.percent, { color: glyphColor }]}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {voiceTileDownloadPercentCopy(
              Math.round(downloadProgress * PERCENT)
            )}
          </Text>
        );
      case 'preparing':
      case 'synthesizing':
        return <ActivityIndicator size="small" color={glyphColor} />;
      case 'speaking':
      case 'buffering':
      case 'paused':
        return (
          <StopIcon
            width={STOP_GLYPH_SIZE}
            height={STOP_GLYPH_SIZE}
            style={{ color: glyphColor }}
            testID="read-aloud-voice-stop-glyph"
          />
        );
      default:
        return (
          <SoundwaveIcon
            width={GLYPH_SIZE}
            height={GLYPH_SIZE}
            style={{ color: glyphColor }}
          />
        );
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={onDelete}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={
        previewActive
          ? VOICE_TILE_STOP_PREVIEW_HINT
          : VOICE_TILE_PLAY_PREVIEW_HINT
      }
      accessibilityState={{ selected, checked: selected }}
      accessibilityActions={deleteActions}
      onAccessibilityAction={handleAccessibilityAction}
      testID={`read-aloud-voice-${voice}`}
      style={({ pressed }) => [styles.tile, pressed && pressedOpacity]}
    >
      <View style={[styles.square, selected && styles.squareSelected]}>
        <LinearGradient
          colors={[withAlpha(theme.text.accent, GRADIENT_ALPHA), 'transparent']}
          start={GRADIENT_START}
          end={GRADIENT_END}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {renderGlyph()}
        {selected && (
          <View style={styles.checkBadge} testID="read-aloud-voice-check">
            <CheckIcon
              width={CHECK_ICON_SIZE}
              height={CHECK_ICON_SIZE}
              style={styles.checkIcon}
            />
          </View>
        )}
      </View>
      <Text
        style={styles.name}
        numberOfLines={NAME_LINES}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {label}
      </Text>
    </Pressable>
  );
};

interface CreateVoiceTileProps {
  onPress: () => void;
}

export const CreateVoiceTile = ({ onPress }: CreateVoiceTileProps) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={VOICE_TILE_CREATE_ACCESSIBILITY_LABEL}
      testID="read-aloud-create-voice"
      style={({ pressed }) => [styles.tile, pressed && pressedOpacity]}
    >
      <View style={styles.square}>
        <PlusIcon
          width={PLUS_GLYPH_SIZE}
          height={PLUS_GLYPH_SIZE}
          style={styles.plusIcon}
        />
      </View>
      <Text
        style={styles.name}
        numberOfLines={NAME_LINES}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {VOICE_TILE_CREATE_LABEL}
      </Text>
    </Pressable>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    tile: {
      width: VOICE_TILE_SIZE,
      gap: space.two,
    },
    square: {
      width: VOICE_TILE_SIZE,
      height: VOICE_TILE_SIZE,
      borderRadius: radius.eighteen,
      borderWidth: stroke.strong,
      borderColor: 'transparent',
      backgroundColor: theme.bg.softTertiary,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    squareSelected: {
      borderColor: theme.text.accent,
      backgroundColor: theme.bg.accentSoft,
    },
    checkBadge: {
      position: 'absolute',
      top: space.two,
      right: space.two,
      width: CHECK_BADGE_SIZE,
      height: CHECK_BADGE_SIZE,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.main,
    },
    checkIcon: {
      color: theme.text.onBrand,
    },
    plusIcon: {
      color: theme.text.primary,
    },
    name: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      textAlign: 'center',
      color: theme.text.primary,
    },
    percent: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
    },
  });
