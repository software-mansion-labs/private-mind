import { createChatTools } from '../utils/tools/chatTools';
import {
  TOOL_GROUPS,
  toolGroupsOn,
  toolsOfGroups,
} from '../constants/tool-groups';

const unused = jest.fn();

const everyToolTheAppCanOffer = () =>
  createChatTools({
    now: () => new Date(),
    readDeviceStatus: unused,
    searchWeb: unused,
    searchDocuments: unused,
    searchConversations: unused,
    actions: {
      copyText: unused,
      openUrl: unused,
      openMap: unused,
      clock: { setTimer: unused, setAlarm: unused },
      clockExists: true,
    },
    calendar: { readEvents: unused, addEvent: unused, updateEvent: unused },
    contacts: {
      findContacts: unused,
      findContactByAddress: unused,
      composeMessage: unused,
      composeEmail: unused,
      dial: unused,
    },
    messages: { readMessages: unused },
    phone: {
      music: { apps: unused, play: unused },
      setFlashlight: unused,
      apps: { list: unused, open: unused },
    },
  }).tools.map((tool) => tool.schema.name);

describe('tool groups', () => {
  it('puts every tool the app can offer in exactly one group', () => {
    const grouped = TOOL_GROUPS.flatMap((group) => [
      ...new Set([...group.tools.ios, ...group.tools.android]),
    ]);
    expect([...grouped].sort()).toEqual(everyToolTheAppCanOffer().sort());
  });

  it('hides the timers, reminders and flashlight group on iOS only', () => {
    const ids = (platform: 'ios' | 'android') =>
      toolGroupsOn(platform).map((group) => group.id);
    expect(ids('android')).toContain('clock-flashlight');
    expect(ids('ios')).not.toContain('clock-flashlight');
    expect(ids('ios')).toHaveLength(TOOL_GROUPS.length - 1);
  });

  it('names the tools of the disabled groups on both platforms', () => {
    expect(toolsOfGroups(['contacts', 'links-maps-apps'])).toEqual(
      new Set([
        'find_contact',
        'call_phone',
        'send_message',
        'send_email',
        'read_messages',
        'open_link',
        'open_map',
        'open_app',
        'copy_to_clipboard',
      ])
    );
    expect(toolsOfGroups([])).toEqual(new Set());
  });
});
