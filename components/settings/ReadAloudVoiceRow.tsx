import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ReverbLanguage } from 'react-native-executorch';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import { previewPlanFor } from '../../utils/readAloudVoices';
import { Feedback } from '../../utils/Feedback';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { READ_ALOUD_PREVIEW_SLOT } from '../../constants/read-aloud';
import CheckIcon from '../../assets/icons/check.svg';
import StopIcon from '../../assets/icons/pause_icon.svg';
import VolumeIcon from '../../assets/icons/volume.svg';
import TrashIcon from '../../assets/icons/trash.svg';

const ICON_SIZE = 18;
const STOP_ICON_SIZE = 12;
const BUTTON_SIZE = 32;
const PERCENT = 100;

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

export const ReadAloudVoiceRow = ({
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

  const handleSelect = useCallback(() => {
    Feedback.toggleOn();
    onSelect();
  }, [onSelect]);

  const handlePreview = useCallback(() => {
    toggle(READ_ALOUD_PREVIEW_SLOT, previewPlanFor(language, voice));
  }, [toggle, language, voice]);

  const previewActive = ACTIVE_PREVIEW_PHASES.includes(phase);
  const previewLabel = previewActive
    ? `Stop preview ${label}`
    : `Preview ${label}`;

  const renderPreviewGlyph = () => {
    if (phase === 'downloading') {
      return (
        <Text style={styles.percent}>
          {Math.round(downloadProgress * PERCENT)}%
        </Text>
      );
    }
    if (phase === 'preparing' || phase === 'synthesizing') {
      return <ActivityIndicator size="small" color={theme.text.primary} />;
    }
    if (phase === 'speaking') {
      return (
        <StopIcon
          width={STOP_ICON_SIZE}
          height={STOP_ICON_SIZE}
          style={styles.icon}
        />
      );
    }
    return (
      <VolumeIcon width={ICON_SIZE} height={ICON_SIZE} style={styles.icon} />
    );
  };

  return (
    <View style={styles.card}>
      <Pressable
        onPress={handleSelect}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        testID={`read-aloud-voice-${voice}`}
        style={({ pressed }) => [styles.select, pressed && pressedOpacity]}
      >
        {selected ? (
          <CheckIcon width={ICON_SIZE} height={ICON_SIZE} style={styles.icon} />
        ) : (
          <View
            style={styles.checkSpacer}
            testID="read-aloud-voice-check-spacer"
          />
        )}
        <Text numberOfLines={1} style={styles.label}>
          {label}
        </Text>
      </Pressable>
      {onDelete && (
        <Pressable
          onPress={onDelete}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${label}`}
          style={({ pressed }) => [styles.button, pressed && pressedOpacity]}
        >
          <TrashIcon width={ICON_SIZE} height={ICON_SIZE} style={styles.icon} />
        </Pressable>
      )}
      <Pressable
        onPress={handlePreview}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={previewLabel}
        testID={`read-aloud-preview-${voice}`}
        style={({ pressed }) => [styles.button, pressed && pressedOpacity]}
      >
        {renderPreviewGlyph()}
      </Pressable>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    select: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    label: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    icon: {
      color: theme.text.primary,
    },
    checkSpacer: {
      width: ICON_SIZE,
      height: ICON_SIZE,
    },
    button: {
      minWidth: BUTTON_SIZE,
      height: BUTTON_SIZE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    percent: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      color: theme.text.primary,
    },
  });
