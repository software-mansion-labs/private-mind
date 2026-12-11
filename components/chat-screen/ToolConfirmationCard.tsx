import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { radius, space } from '../../constants/design-system';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { useToolConfirmationStore } from '../../store/toolConfirmationStore';

const DETAIL_MAX_LINES = 4;
const CANCEL_LABEL = 'Cancel';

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
      <Text style={styles.title}>{pending.title}</Text>
      <Text style={styles.detail} numberOfLines={DETAIL_MAX_LINES}>
        {pending.detail}
      </Text>
      <View style={styles.actions}>
        <SecondaryButton
          text={pending.cancelLabel ?? CANCEL_LABEL}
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
      gap: space.two,
      padding: space.four,
      marginBottom: space.three,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softSecondary,
    },
    title: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
    detail: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      color: theme.text.defaultSecondary,
    },
    actions: {
      flexDirection: 'row',
      gap: space.two,
      marginTop: space.one,
    },
    button: {
      flex: 1,
    },
  });
