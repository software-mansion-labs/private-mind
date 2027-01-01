import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space, stroke } from '../../constants/design-system';
import CloseIcon from '../../assets/icons/close.svg';
import EditIcon from '../../assets/icons/edit.svg';
import ImageIcon from '../../assets/icons/image.svg';
import type { QueuedMessage } from '../../database/queuedMessageRepository';

const ICON_SIZE = 14;
const ROW_HIT_SLOP = 8;
const ATTACHMENT_ONLY_LABEL = 'Attachment';

interface Props {
  messages: readonly QueuedMessage[];
  waitingForUser: boolean;
  onEdit: (message: QueuedMessage) => void;
  onRemove: (message: QueuedMessage) => void;
  onSendNext: () => void;
}

const QueuedMessages = ({
  messages,
  waitingForUser,
  onEdit,
  onRemove,
  onSendNext,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  if (!messages.length) return null;

  return (
    <View style={styles.queue} testID="queued-messages">
      <View style={styles.header}>
        <Text style={styles.title}>Queued · {messages.length}</Text>
        {waitingForUser && (
          <Pressable
            style={({ pressed }) => [
              styles.sendNext,
              pressed && pressedOpacity,
            ]}
            onPress={onSendNext}
            accessibilityRole="button"
            testID="queued-send-next"
          >
            <Text style={styles.sendNextLabel}>Send next</Text>
          </Pressable>
        )}
      </View>
      {messages.map((message) => (
        <View key={message.id} style={styles.row} testID="queued-message">
          {message.attachments.length > 0 && (
            <ImageIcon
              width={ICON_SIZE}
              height={ICON_SIZE}
              style={{ color: theme.text.onChatBarMuted }}
            />
          )}
          <Text style={styles.text} numberOfLines={1}>
            {message.text || ATTACHMENT_ONLY_LABEL}
          </Text>
          <Pressable
            style={({ pressed }) => pressed && pressedOpacity}
            onPress={() => onEdit(message)}
            hitSlop={ROW_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Edit queued message"
            testID="queued-message-edit"
          >
            <EditIcon
              width={ICON_SIZE}
              height={ICON_SIZE}
              style={{ color: theme.text.onChatBarMuted }}
            />
          </Pressable>
          <Pressable
            style={({ pressed }) => pressed && pressedOpacity}
            onPress={() => onRemove(message)}
            hitSlop={ROW_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Remove queued message"
            testID="queued-message-remove"
          >
            <CloseIcon
              width={ICON_SIZE}
              height={ICON_SIZE}
              style={{ color: theme.text.onChatBarMuted }}
            />
          </Pressable>
        </View>
      ))}
    </View>
  );
};

export default QueuedMessages;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    queue: {
      gap: space.two,
      paddingBottom: space.two,
      marginBottom: space.two,
      borderBottomWidth: stroke.soft,
      borderBottomColor: theme.text.onChatBarMuted,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      color: theme.text.onChatBarMuted,
      fontSize: fontSizes.xs,
      fontFamily: fontFamily.medium,
    },
    sendNext: {
      paddingVertical: space.one,
      paddingHorizontal: space.twoHalf,
      borderRadius: radius.full,
      borderWidth: stroke.soft,
      borderColor: theme.text.onChatBar,
    },
    sendNextLabel: {
      color: theme.text.onChatBar,
      fontSize: fontSizes.xs,
      fontFamily: fontFamily.medium,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.twoHalf,
    },
    text: {
      flex: 1,
      color: theme.text.onChatBar,
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.regular,
    },
  });
