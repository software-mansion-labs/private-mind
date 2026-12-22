import { Keyboard } from 'react-native';

// Not Keyboard.isVisible(): unfolding an iPhone Duo reports a shown keyboard of zero height that may never hide.
export const keyboardOnScreen = () => (Keyboard.metrics()?.height ?? 0) > 0;
