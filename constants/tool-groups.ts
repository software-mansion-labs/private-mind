export type ToolGroupId =
  | 'date-time-calculator'
  | 'units'
  | 'device-status'
  | 'documents-chats'
  | 'web'
  | 'calendar'
  | 'contacts'
  | 'clock-flashlight'
  | 'music'
  | 'links-maps-apps';

export type ToolPlatform = 'ios' | 'android';

export interface ToolGroup {
  id: ToolGroupId;
  tools: Record<ToolPlatform, readonly string[]>;
}

const onBothPlatforms = (
  tools: readonly string[]
): Record<ToolPlatform, readonly string[]> => ({ ios: tools, android: tools });

export const TOOL_GROUPS: readonly ToolGroup[] = [
  {
    id: 'date-time-calculator',
    tools: onBothPlatforms(['get_current_datetime', 'calculate']),
  },
  { id: 'units', tools: onBothPlatforms(['convert_units']) },
  { id: 'device-status', tools: onBothPlatforms(['get_device_status']) },
  {
    id: 'documents-chats',
    tools: onBothPlatforms(['search_documents', 'search_conversations']),
  },
  { id: 'web', tools: onBothPlatforms(['web_search']) },
  {
    id: 'calendar',
    tools: onBothPlatforms([
      'read_calendar',
      'add_calendar_event',
      'edit_calendar_event',
    ]),
  },
  {
    id: 'contacts',
    tools: {
      ios: ['find_contact', 'call_phone', 'send_message', 'send_email'],
      android: [
        'find_contact',
        'call_phone',
        'send_message',
        'send_email',
        'read_messages',
      ],
    },
  },
  {
    id: 'clock-flashlight',
    tools: {
      ios: [],
      android: ['set_timer', 'set_reminder', 'set_flashlight'],
    },
  },
  { id: 'music', tools: onBothPlatforms(['play_music']) },
  {
    id: 'links-maps-apps',
    tools: {
      ios: ['open_link', 'open_map', 'copy_to_clipboard'],
      android: ['open_link', 'open_map', 'open_app', 'copy_to_clipboard'],
    },
  },
];

export const platformOfTools = (os: string): ToolPlatform =>
  os === 'android' ? 'android' : 'ios';

export const toolGroupsOn = (platform: ToolPlatform): ToolGroup[] =>
  TOOL_GROUPS.filter((group) => group.tools[platform].length > 0);

export const toolsOfGroups = (groupIds: readonly string[]): Set<string> =>
  new Set(
    TOOL_GROUPS.filter((group) => groupIds.includes(group.id)).flatMap(
      (group) => [...group.tools.ios, ...group.tools.android]
    )
  );
