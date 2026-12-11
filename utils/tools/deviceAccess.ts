import { Linking } from 'react-native';
import type { ToolAccess } from '../../database/chatRepository';
import { openMessageAccessSettings } from '../../modules/message-notifications';

export const openAccessSettings = async (access: ToolAccess): Promise<void> => {
  if (access === 'messages' && (await openMessageAccessSettings())) return;
  await Linking.openSettings();
};
