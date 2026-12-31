import { Keyboard } from 'react-native';

// TODO: replace with Keyboard.isVisible() on React Native 0.89+, until then it can stay true after an iPhone Duo folds (https://github.com/react/react-native/pull/59559).
export const keyboardOnScreen = () => (Keyboard.metrics()?.height ?? 0) > 0;
