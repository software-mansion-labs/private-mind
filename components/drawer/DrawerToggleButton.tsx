import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import Menu from '../../assets/icons/menu.svg';
import { pressedOpacity } from '../../styles/pressable';
import { useHeaderActionsBusy } from '../../hooks/useHeaderActions';
import { useOpenDrawerAction } from '../../hooks/useOpenDrawerAction';
import HeaderActionIcon from '../HeaderActionIcon';
import HeaderGlassButton, { headerGlassButtonFill } from '../HeaderGlassButton';
import { space } from '../../constants/design-system';
import { useSidebar } from './SidebarContext';

interface Props {
  glass?: boolean;
}

const DrawerToggleButton = ({ glass = false }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const looksBusy = useHeaderActionsBusy();
  const handlePress = useOpenDrawerAction();
  const { available: sidebarHasItsOwnToggle } = useSidebar();

  const button = (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        glass ? headerGlassButtonFill : styles.button,
        pressed && pressedOpacity,
      ]}
      hitSlop={15}
      testID="drawer-toggle"
    >
      <HeaderActionIcon
        icon={Menu}
        width={16}
        height={14}
        color={theme.text.primary}
        dimmed={looksBusy}
      />
    </Pressable>
  );

  if (sidebarHasItsOwnToggle) return null;
  if (!glass) return button;

  return <HeaderGlassButton edge="leading">{button}</HeaderGlassButton>;
};

export default React.memo(DrawerToggleButton);

const createStyles = () =>
  StyleSheet.create({
    button: {
      justifyContent: 'center',
      alignItems: 'center',
      marginLeft: space.four,
    },
  });
