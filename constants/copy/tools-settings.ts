import type { ToolGroupId, ToolPlatform } from '../tool-groups';

export const SETTINGS_TOOLS_ROW_LABEL = 'Tools';
export const TOOLS_SETTINGS_TITLE = 'Tools (experimental)';
export const TOOLS_SETTINGS_MASTER_LABEL = 'Use tools';
export const TOOLS_SETTINGS_MASTER_DESCRIPTION =
  'Tools work with LFM 3 and are not used with photos or when thinking is on.';
export const TOOLS_SETTINGS_GROUPS_SECTION = 'What tools can do';
export const TOOLS_SETTINGS_ASKS_FIRST_NOTE =
  'Anything that acts for you, like calling, sending a message or changing your calendar, asks you first.';
export const TOOLS_SETTINGS_ON = 'On';
export const TOOLS_SETTINGS_OFF = 'Off';

export interface ToolGroupCopy {
  label: string;
  description: string;
}

const TOOL_GROUP_COPY: Record<ToolGroupId, ToolGroupCopy> = {
  'date-time-calculator': {
    label: 'Date, time and calculator',
    description: 'Check the date and time, and do exact sums.',
  },
  'units': {
    label: 'Units and currency',
    description: 'Convert units, and currencies when Web is on.',
  },
  'device-status': {
    label: 'Battery and storage',
    description: 'Check the battery level and free space on this phone.',
  },
  'documents-chats': {
    label: 'Your documents and earlier chats',
    description: 'Search files added to the chat and your other chats.',
  },
  'web': {
    label: 'Web search',
    description: 'Look things up online, asking first when Web is off.',
  },
  'calendar': {
    label: 'Calendar',
    description: 'Read your calendar and add or move events.',
  },
  'contacts': {
    label: 'Contacts, calls and messages',
    description: 'Find contacts, call, and write texts or emails.',
  },
  'clock-flashlight': {
    label: 'Timers, reminders and flashlight',
    description: 'Set timers and reminders, and turn the flashlight on or off.',
  },
  'music': {
    label: 'Music',
    description: 'Play a song, artist or playlist in your music app.',
  },
  'links-maps-apps': {
    label: 'Links, maps and copying',
    description: 'Open links and places on the map, and copy text.',
  },
};

const ANDROID_TOOL_GROUP_COPY: Partial<Record<ToolGroupId, ToolGroupCopy>> = {
  'contacts': {
    label: 'Contacts, calls and messages',
    description:
      'Find contacts, call, write texts or emails, and read messages you get.',
  },
  'links-maps-apps': {
    label: 'Links, maps, apps and copying',
    description: 'Open links, places on the map and other apps, and copy text.',
  },
};

export const toolGroupCopy = (
  id: ToolGroupId,
  platform: ToolPlatform
): ToolGroupCopy =>
  (platform === 'android' && ANDROID_TOOL_GROUP_COPY[id]) ||
  TOOL_GROUP_COPY[id];
