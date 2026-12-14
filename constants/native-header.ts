import { Platform } from 'react-native';

export const usesNativeChatHeader = () => Platform.OS === 'ios';
