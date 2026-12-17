import React, { createContext, useContext, useMemo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { Theme } from '../styles/colors';
import { radius } from '../constants/design-system';
import { MODAL_CARD_WIDTH, modalCardHeight } from '../constants/modal-card';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

interface CardSize {
  width: number;
  height: number;
}

const ModalCardSizeContext = createContext<CardSize | null>(null);

export const useModalCardSize = () => useContext(ModalCardSizeContext);

interface Props {
  onDismiss: () => void;
  children: React.ReactNode;
}

const ModalCard = ({ onDismiss, children }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const window = useWindowDimensions();
  const height = modalCardHeight(window);
  const size = useMemo(() => ({ width: MODAL_CARD_WIDTH, height }), [height]);
  return (
    <View style={styles.backdrop}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Close"
        testID="modal-card-backdrop"
      />
      <View style={[styles.card, size]}>
        <ModalCardSizeContext.Provider value={size}>
          <SafeAreaInsetsContext.Provider value={NO_INSETS}>
            {children}
          </SafeAreaInsetsContext.Provider>
        </ModalCardSizeContext.Provider>
      </View>
    </View>
  );
};

export default ModalCard;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.overlay,
    },
    card: {
      borderRadius: radius.twenty,
      borderCurve: 'continuous',
      overflow: 'hidden',
      backgroundColor: theme.bg.softPrimary,
    },
  });
