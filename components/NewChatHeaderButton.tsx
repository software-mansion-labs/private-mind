import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ChatIcon from '../assets/icons/chat.svg';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { pressedOpacity } from '../styles/pressable';
import {
  useHeaderActionsBusy,
  useNewChatAction,
} from '../hooks/useHeaderActions';
import HeaderActionIcon from './HeaderActionIcon';
import HeaderGlassButton, { headerGlassButtonFill } from './HeaderGlassButton';
import { space } from '../constants/design-system';

interface Props {
  noOp?: boolean;
  glass?: boolean;
}

const NewChatHeaderButton = ({ noOp = false, glass = false }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const looksBusy = useHeaderActionsBusy();
  const handlePress = useNewChatAction(noOp);

  const button = (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        glass ? headerGlassButtonFill : styles.button,
        pressed && pressedOpacity,
      ]}
      hitSlop={15}
      testID="new-chat-header-button"
    >
      <HeaderActionIcon
        icon={ChatIcon}
        width={20}
        height={20}
        color={theme.text.primary}
        dimmed={looksBusy}
      />
    </Pressable>
  );

  if (!glass) return button;

  return <HeaderGlassButton edge="trailing">{button}</HeaderGlassButton>;
};

export default NewChatHeaderButton;

const createStyles = () =>
  StyleSheet.create({
    button: {
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: space.four,
    },
  });
