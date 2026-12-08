import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import {
  radius,
  space,
  stroke,
  textStyles,
} from '../../constants/design-system';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { useToolConfirmationStore } from '../../store/toolConfirmationStore';
import ToolIcon from './ToolIcon';

const DETAIL_MAX_LINES = 6;
const BUTTON_HEIGHT = 44;

type ToolConfirmationCardProps = {
  messageLocalId?: number;
};

export default function ToolConfirmationCard({
  messageLocalId,
}: ToolConfirmationCardProps) {
  const { styles } = useThemedStyles(createStyles);
  const pending = useToolConfirmationStore((state) =>
    state.pending && state.pending.messageLocalId === messageLocalId
      ? state.pending
      : null
  );
  const respond = useToolConfirmationStore((state) => state.respond);
  const handleConfirm = useCallback(() => respond(true), [respond]);
  const handleCancel = useCallback(() => respond(false), [respond]);

  if (!pending) return null;

  return (
    <View
      style={styles.card}
      testID="tool-confirmation-card"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.header}>
        <ToolIcon toolName={pending.toolName} />
        <View style={styles.texts}>
          <Text style={styles.title} accessibilityRole="header">
            {pending.title}
          </Text>
          {pending.detail ? (
            <Text style={styles.detail} numberOfLines={DETAIL_MAX_LINES}>
              {pending.detail}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <SecondaryButton
          text="Cancel"
          onPress={handleCancel}
          style={styles.button}
        />
        <PrimaryButton
          text={pending.confirmLabel}
          onPress={handleConfirm}
          style={styles.button}
        />
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: space.four,
      padding: space.four,
      marginBottom: space.three,
      borderRadius: radius.eighteen,
      borderWidth: stroke.soft,
      borderColor: theme.border.group,
      backgroundColor: theme.bg.group,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.three,
    },
    texts: {
      flex: 1,
      gap: space.one,
    },
    title: {
      ...textStyles.bodyPrimaryBold,
      color: theme.text.primary,
    },
    detail: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultSecondary,
    },
    actions: {
      flexDirection: 'row',
      gap: space.two,
    },
    button: {
      flex: 1,
      height: BUTTON_HEIGHT,
    },
  });
