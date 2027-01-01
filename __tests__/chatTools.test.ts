import {
  createChatTools,
  describeDateTime,
  describeDeviceStatus,
  toolSchemasOf,
} from '../utils/tools/chatTools';

const deps = {
  now: () => new Date(2026, 10, 26, 9, 7),
  readDeviceStatus: async () => ({
    batteryLevel: 0.456,
    charging: true,
    freeStorageBytes: 52.4 * 1024 ** 3,
    totalStorageBytes: 256 * 1024 ** 3,
  }),
};

const MAX_SCHEMA_CHARS = 420;
const MAX_TURN_SCHEMA_CHARS = 1500;

describe('chat tools', () => {
  it('offers web search only when the turn may reach the web', () => {
    const offline = toolSchemasOf(createChatTools(deps)).map(
      (tool) => tool.name
    );
    const online = toolSchemasOf(
      createChatTools({ ...deps, searchWeb: async () => '' })
    ).map((tool) => tool.name);
    expect(offline).toEqual([
      'get_current_datetime',
      'calculate',
      'get_device_status',
      'convert_units',
    ]);
    expect(online).toContain('web_search');
  });

  it('keeps every schema small, because each one costs prompt tokens on every turn', () => {
    const sizes = toolSchemasOf(
      createChatTools({
        ...deps,
        searchWeb: async () => '',
        searchDocuments: async () => '',
        searchConversations: async () => '',
        actions: {
          copyText: async () => {},
          openUrl: async () => true,
          openMap: async () => 'launched' as const,
          clock: {
            setTimer: async () => true,
            setAlarm: async () => true,
            dismissAlarm: async () => true,
          },
        },
        calendar: {
          readEvents: async () => [],
          addEvent: async () => 'unknown' as const,
          updateEvent: async () => 'saved' as const,
        },
        contacts: {
          findContacts: async () => [],
          findContactByAddress: async () => null,
          composeMessage: async () => true,
          composeEmail: async () => true,
          addContact: async () => 'saved' as const,
          dial: async () => true,
        },
        messages: {
          readMessages: async () => [],
        },
        phone: {
          music: {
            apps: async () => [],
            play: async () => ({ result: 'launched' as const }),
          },
          setFlashlight: async () => true,
          apps: { list: () => [], open: async () => true },
        },
      })
    )
      .map((schema) => JSON.stringify(schema).length)
      .sort((a, b) => b - a);
    expect(sizes[0]).toBeLessThan(MAX_SCHEMA_CHARS);
    expect(sizes.slice(0, 5).reduce((sum, size) => sum + size, 0)).toBeLessThan(
      MAX_TURN_SCHEMA_CHARS
    );
  });

  it('states the date, weekday and time with the offset', () => {
    expect(describeDateTime(new Date(2026, 10, 26, 9, 7))).toMatch(
      /^Thursday, 26 November 2026 \(2026-11-26\), local time 09:07, UTC[+-]\d\d:\d\d$/
    );
  });

  it('states battery and storage in round numbers', () => {
    expect(
      describeDeviceStatus({
        batteryLevel: 0.456,
        charging: true,
        freeStorageBytes: 52.4 * 1024 ** 3,
        totalStorageBytes: 256 * 1024 ** 3,
      })
    ).toBe('Battery level: 46%, charging\nFree storage: 52.4 GB of 256.0 GB');
  });

  it('says what it could not read', () => {
    expect(
      describeDeviceStatus({
        batteryLevel: null,
        charging: null,
        freeStorageBytes: null,
        totalStorageBytes: null,
      })
    ).toBe('Battery level: unknown\nFree storage: unknown');
  });

  it('runs the web search with the query the model chose', async () => {
    const searchWeb = jest.fn(async () => 'Excerpt about the rate.');
    const tools = createChatTools({ ...deps, searchWeb }).tools;
    const web = tools.find((tool) => tool.schema.name === 'web_search')!;
    await expect(web.execute({ query: 'euro zloty rate' })).resolves.toBe(
      'Excerpt about the rate.'
    );
    expect(searchWeb).toHaveBeenCalledWith('euro zloty rate', undefined);
  });

  it('tells the model when the web found nothing', async () => {
    const tools = createChatTools({
      ...deps,
      searchWeb: async () => ' ',
    }).tools;
    const web = tools.find((tool) => tool.schema.name === 'web_search')!;
    await expect(web.execute({ query: 'x' })).resolves.toBe(
      'No results found for "x".'
    );
  });
});
