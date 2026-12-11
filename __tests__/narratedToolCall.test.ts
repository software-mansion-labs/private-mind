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

  it('reads the call with the markers Gemma 4 wraps it in', () => {
    expect(
      recoverNarratedCall(
        '<|tool_call>call:read_calendar{date:<|"|>tomorrow<|"|>}<tool_call|>',
        toolSet
      )?.calls
    ).toEqual([{ name: 'read_calendar', arguments: { date: 'tomorrow' } }]);
  });

  it('reads each call when Gemma 4 writes two in one answer', () => {
    expect(
      recoverNarratedCall(
        '<|tool_call>call:read_calendar{date:<|"|>today<|"|>}<tool_call|><|tool_call>call:read_calendar{date:<|"|>tomorrow<|"|>}<tool_call|>',
        toolSet
      )?.calls
    ).toEqual([
      { name: 'read_calendar', arguments: { date: 'today' } },
      { name: 'read_calendar', arguments: { date: 'tomorrow' } },
    ]);
  });

  it('refuses the answer when one of its calls does not parse', () => {
    expect(
      recoverNarratedCall(
        'call:read_calendar{date:today}call:read_calendar{day:tomorrow}',
        toolSet
      )
    ).toBeNull();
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

describe('recoverNarratedCall in Python call syntax', () => {
  const withCalculator = {
    tools: [...toolSet.tools, toolNamed('calculate', ['expression'])],
  } as unknown as ChatToolSet;

  it('reads the bracketed call LFM 2.5 writes, ignoring the text after it', () => {
    expect(
      recoverNarratedCall(
        '[calculate(expression="(18/100) * 4250")]I will calculate it.',
        withCalculator
      )?.calls
    ).toEqual([
      { name: 'calculate', arguments: { expression: '(18/100) * 4250' } },
    ]);
  });

  it('reads the call with the markers LFM 2.5 wraps it in', () => {
    expect(
      recoverNarratedCall(
        '<|tool_call_start|>[calculate(expression="17*23")]<|tool_call_end|>',
        withCalculator
      )?.calls
    ).toEqual([{ name: 'calculate', arguments: { expression: '17*23' } }]);
  });

  it('reads keyword arguments in single quotes', () => {
    expect(
      recoverNarratedCall(
        "convert_units(value='350', from='F', to='C')",
        withCalculator
      )?.calls
    ).toEqual([
      {
        name: 'convert_units',
        arguments: { value: '350', from: 'F', to: 'C' },
      },
    ]);
  });

  it('refuses a positional argument it cannot name', () => {
    expect(
      recoverNarratedCall(
        "convert_units(350, from='F', to='C')",
        withCalculator
      )
    ).toBeNull();
  });
});

describe('recoverNarratedCall in a fenced block', () => {
  it('reads a block whose JSON starts on the fence line and names the tool under "function"', () => {
    expect(
      recoverNarratedCall(
        'मैं `read_calendar` को इस तरह से कॉल करता हूँ:\n\n```{\n  "function": "read_calendar",\n  "arguments": {\n    "date": "कल"\n  }\n}\n```',
        toolSet
      )
    ).toEqual({
      calls: [{ name: 'read_calendar', arguments: { date: 'कल' } }],
      text: 'मैं `read_calendar` को इस तरह से कॉल करता हूँ:',
    });
  });
  it('reads a one-line block that names the tool under "tool_call" (S26: dev-hi-1)', () => {
    expect(
      recoverNarratedCall(
        'मैं `read_calendar` को सीधे कॉल कर सकता हूँ।\n\n```{"tool_call": "read_calendar"}```\n\nपरिणाम आता है।',
        toolSet
      )
    ).toEqual({
      calls: [{ name: 'read_calendar', arguments: {} }],
      text: 'मैं `read_calendar` को सीधे कॉल कर सकता हूँ।',
    });
  });
});
