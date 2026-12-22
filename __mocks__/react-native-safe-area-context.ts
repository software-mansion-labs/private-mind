import { createContext } from 'react';

const insets = { top: 0, bottom: 0, left: 0, right: 0 };
const frame = { x: 0, y: 0, width: 390, height: 844 };

export const useSafeAreaInsets = () => insets;
export const useSafeAreaFrame = () => frame;
export const SafeAreaInsetsContext = createContext(insets);
export const SafeAreaProvider = ({ children }: { children: unknown }) =>
  children;
export const SafeAreaView = 'SafeAreaView';
