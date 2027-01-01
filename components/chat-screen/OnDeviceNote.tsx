import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useHostedPlace } from '../../hooks/useHostedPlace';
import {
  DOCUMENT_QUESTIONS_LEAVE_NOTE,
  HARD_QUESTIONS_LEAVE_NOTE,
  hostedNote,
  MIXED_CHAT_NOTE,
} from '../../constants/hosted-models';
import { useAnswersLeftPhone } from '../../hooks/useAnswersLeftPhone';
import {
  QuestionsThatMayLeavePhone,
  useQuestionsThatMayLeavePhone,
} from '../../hooks/useQuestionsThatMayLeavePhone';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { space } from '../../constants/design-system';
import ShieldIcon from '../../assets/icons/shield-check.svg';
import { pressedOpacity } from '../../styles/pressable';
import { usePrivacySheetStore } from '../../store/privacySheetStore';
import { Feedback } from '../../utils/Feedback';

const SHIELD_WIDTH = 10;
const SHIELD_HEIGHT = 12;
const NOTE_MAX_WIDTH = 260;

export const ON_DEVICE_NOTE =
  'Everything happens on your device, even offline.';
export const LEARN_MORE = 'Learn\u00a0more';

const noteForQuestionsThatMayLeave = (
  questions: QuestionsThatMayLeavePhone
): string => {
  if (questions === 'documents') return DOCUMENT_QUESTIONS_LEAVE_NOTE;
  if (questions === 'hardQuestions') return HARD_QUESTIONS_LEAVE_NOTE;
  return ON_DEVICE_NOTE;
};

export default function OnDeviceNote() {
  const { styles } = useThemedStyles(createStyles);
  const hostedPlace = useHostedPlace();
  const answersLeftPhone = useAnswersLeftPhone();
  const questionsThatMayLeave = useQuestionsThatMayLeavePhone();
  const note = hostedPlace
    ? hostedNote(hostedPlace)
    : answersLeftPhone
      ? MIXED_CHAT_NOTE
      : noteForQuestionsThatMayLeave(questionsThatMayLeave);
  const openPrivacySheet = usePrivacySheetStore(
    (state) => state.openPrivacySheet
  );

  return (
    <Pressable
      onPress={() => {
        Feedback.sheetOpen();
        openPrivacySheet();
      }}
      style={({ pressed }) => [styles.note, pressed && pressedOpacity]}
      accessibilityRole="button"
      accessibilityLabel={`${note} ${LEARN_MORE}`}
      accessibilityHint="Shows how your chats stay private"
      testID="on-device-note"
    >
      <ShieldIcon
        width={SHIELD_WIDTH}
        height={SHIELD_HEIGHT}
        style={styles.shield}
      />
      <Text style={styles.text}>
        {note} <Text style={styles.link}>{LEARN_MORE}</Text>
      </Text>
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    note: {
      alignSelf: 'center',
      maxWidth: NOTE_MAX_WIDTH,
      alignItems: 'center',
      gap: space.one + space.half,
      marginBottom: space.six,
    },
    shield: {
      color: theme.text.accent,
    },
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
      textAlign: 'center',
    },
    link: {
      fontFamily: fontFamily.medium,
      color: theme.text.accent,
    },
  });
