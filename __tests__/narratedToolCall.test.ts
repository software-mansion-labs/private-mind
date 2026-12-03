import { recoverNarratedCall } from '../utils/tools/narratedToolCall';
import type { ChatTool, ChatToolSet } from '../utils/tools/chatTools';

const toolNamed = (name: string, keys: string[], required = keys): ChatTool =>
  ({
    schema: {
      name,
      description: name,
      parameters: {
        type: 'object',
        properties: Object.fromEntries(
          keys.map((key) => [key, { type: 'string' }])
        ),
        required,
      },
    },
  }) as unknown as ChatTool;

const toolSet = {
  tools: [
    toolNamed('convert_units', ['value', 'from', 'to']),
    toolNamed('read_calendar', ['date'], []),
  ],
} as unknown as ChatToolSet;

describe('recoverNarratedCall in keyed syntax', () => {
  it('splits arguments only where the next known key starts', () => {
    expect(
      recoverNarratedCall(
        'call:convert_units{from:EUR,to:PLN,value:2,500}',
        toolSet
      )
    ).toEqual({
      calls: [
        {
          name: 'convert_units',
          arguments: { from: 'EUR', to: 'PLN', value: '2,500' },
        },
      ],
      text: '',
    });
  });

  it('refuses a call missing a required argument', () => {
    expect(
      recoverNarratedCall('call:convert_units{from:EUR,to:PLN}', toolSet)
    ).toBeNull();
  });

  it('refuses a key the tool does not take', () => {
    expect(
      recoverNarratedCall('call:read_calendar{day:tomorrow}', toolSet)
    ).toBeNull();
  });

  it('ignores the syntax inside a longer answer', () => {
    expect(
      recoverNarratedCall(
        'You could run call:read_calendar{date:tomorrow}',
        toolSet
      )
    ).toBeNull();
  });
});
