import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { bottomBarPadding, space, stroke } from '../../constants/design-system';

interface Props {
  testID?: string;
  children: React.ReactNode;
}

export const ActionBar = ({ testID, children }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View testID={testID} style={styles.bar}>
      {children}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    bar: {
      gap: space.three,
      paddingTop: space.three,
      paddingHorizontal: space.four,
      paddingBottom: bottomBarPadding(theme.insets.bottom),
      borderTopWidth: stroke.soft,
      borderTopColor: theme.border.soft,
      backgroundColor: theme.bg.softPrimary,
    },
  });
