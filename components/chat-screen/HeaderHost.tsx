import {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import type { ViewStyle } from 'react-native';
import type { AnimatedStyle } from 'react-native-reanimated';

export interface BackdropBehindNotices {
  node: ReactNode;
  style?: AnimatedStyle<ViewStyle>;
}

interface HeaderHost {
  shift: number;
  showBehindNotices: (backdrop: BackdropBehindNotices | null) => void;
}

const NO_HEADER_HOST: HeaderHost = {
  shift: 0,
  showBehindNotices: () => {},
};

export const HeaderHostContext = createContext<HeaderHost>(NO_HEADER_HOST);

export const useHeaderHostShift = () => useContext(HeaderHostContext).shift;

export const useBackdropBehindNotices = (
  node: ReactNode | null,
  style?: AnimatedStyle<ViewStyle>
) => {
  const { showBehindNotices } = useContext(HeaderHostContext);
  useLayoutEffect(() => {
    if (!node) return;
    showBehindNotices({ node, style });
    return () => showBehindNotices(null);
  }, [node, style, showBehindNotices]);
};
