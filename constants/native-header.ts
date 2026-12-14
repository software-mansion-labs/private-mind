import { Platform } from 'react-native';

export const usesNativeHeader = () => Platform.OS === 'ios';
