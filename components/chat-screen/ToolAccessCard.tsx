import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import SettingsIcon from '../../assets/icons/settings.svg';
import type { ToolAccess } from '../../database/chatRepository';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius, space, textStyles } from '../../constants/design-system';
import { openAccessSettings } from '../../utils/tools/deviceAccess';
import SecondaryButton from '../SecondaryButton';

const BUTTON_ICON_SIZE = 16;

const ACCESS_COPY: Record<ToolAccess, { title: string; body: string }> = {
  calendar: {
    title: 'Calendar access is off',
    body: 'Allow Private Mind to use your calendar in Settings, then ask again.',
  },
  contacts: {
    title: 'Contacts access is off',
    body: 'Allow Private Mind to use your contacts in Settings, then ask again.',
  },
  messages: {
    title: 'Notification access is off',
    body: 'Private Mind reads incoming messages from notifications. Turn on its notification access, then ask again.',
  },
};

interface Props {
  access: ToolAccess;
}

const ToolAccessCard = ({ access }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const copy = ACCESS_COPY[access];

  const handleOpenSettings = () => openAccessSettings(access);

  return (
    <View style={styles.card} testID={`tool-access-card-${access}`}>
      <Text style={styles.title} accessibilityRole="header">
        {copy.title}
      </Text>
      <Text style={styles.body}>{copy.body}</Text>
      <SecondaryButton
        text="Open Settings"
        onPress={handleOpenSettings}
        accessibilityRole="button"
        accessibilityHint="Opens the phone settings where this access is allowed"
        icon={
          <SettingsIcon
            width={BUTTON_ICON_SIZE}
            height={BUTTON_ICON_SIZE}
            style={styles.buttonIcon}
          />
        }
        style={styles.button}
      />
    </View>
  );
};

export default memo(ToolAccessCard);

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: space.one,
      padding: space.four,
      marginTop: space.two,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    title: {
      ...textStyles.bodyPrimaryBold,
      color: theme.text.primary,
    },
    body: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultSecondary,
    },
    button: {
      alignSelf: 'flex-start',
      height: 40,
      marginTop: space.two,
      gap: space.two,
    },
    buttonIcon: {
      color: theme.text.primary,
    },
  });
