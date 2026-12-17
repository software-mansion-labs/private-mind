import {
  createToolCallGate,
  parseToolCalls,
  withoutToolCallMarkup,
} from '../utils/tools/toolCallFormat';

const LFM_CALL =
  '<tool_call>\n<function=calculate>\n<parameter=expression>\n17*23\n</parameter>\n</function>\n</tool_call>';

describe('parseToolCalls', () => {
  it('treats a call whose opening tag the model dropped as malformed, not as the answer', () => {
    const written =
      'Kul lagat 4,084.80 hai.\n\n```web_search**:\nquery: "petrol"\n\n</parameter>\n</function>\n</tool_call>';
    expect(parseToolCalls(written)).toMatchObject({ kind: 'malformed' });
  });

  it('reads the XML call LFM 3 writes, with each parameter as a string', () => {
    expect(parseToolCalls(LFM_CALL)).toEqual({
      kind: 'calls',
      calls: [{ name: 'calculate', arguments: { expression: '17*23' } }],
      text: '',
    });
  });

  it('reads a call to a tool without parameters', () => {
    expect(
      parseToolCalls(
        '<tool_call>\n<function=get_current_datetime>\n</function>\n</tool_call>'
      )
    ).toEqual({
      kind: 'calls',
      calls: [{ name: 'get_current_datetime', arguments: {} }],
      text: '',
    });
  });

  it('keeps a multi-line parameter value intact', () => {
    const parsed = parseToolCalls(
      '<tool_call>\n<function=web_search>\n<parameter=query>\nweather\nKraków\n</parameter>\n</function>\n</tool_call>'
    );
    expect(parsed).toMatchObject({
      calls: [{ arguments: { query: 'weather\nKraków' } }],
    });
  });

  it('reads the JSON call other templates use', () => {
    expect(
      parseToolCalls(
        '<tool_call>\n{"name": "web_search", "arguments": {"query": "zloty euro rate"}}\n</tool_call>'
      )
    ).toEqual({
      kind: 'calls',
      calls: [{ name: 'web_search', arguments: { query: 'zloty euro rate' } }],
      text: '',
    });
  });

  it('accepts JSON arguments sent as an encoded string', () => {
    expect(
      parseToolCalls(
        '<tool_call>{"name": "calculate", "arguments": "{\\"expression\\": \\"2+2\\"}"}</tool_call>'
      )
    ).toMatchObject({ calls: [{ arguments: { expression: '2+2' } }] });
  });

  it('reads two calls in one reply', () => {
    const parsed = parseToolCalls(
      `${LFM_CALL}\n\n<tool_call>\n<function=get_device_status>\n</function>\n</tool_call>`
    );
    expect(parsed).toMatchObject({
      kind: 'calls',
      calls: [{ name: 'calculate' }, { name: 'get_device_status' }],
    });
  });

  it('keeps no more calls than one round runs', () => {
    const parsed = parseToolCalls([LFM_CALL, LFM_CALL, LFM_CALL].join('\n'));
    expect(parsed.kind === 'calls' && parsed.calls).toHaveLength(2);
  });

  it('accepts a call the model left unclosed when it stopped', () => {
    expect(
      parseToolCalls(
        '<tool_call>\n<function=calculate>\n<parameter=expression>\n2^10\n</parameter>\n'
      )
    ).toMatchObject({
      calls: [{ name: 'calculate', arguments: { expression: '2^10' } }],
    });
  });

  it('returns the text written before the call', () => {
    expect(parseToolCalls(`Let me work it out.\n${LFM_CALL}`)).toMatchObject({
      text: 'Let me work it out.',
    });
  });

  it('finds no call in a plain answer', () => {
    expect(parseToolCalls('The answer is 391.')).toEqual({ kind: 'none' });
  });

  it('reads a reply that is only a fenced JSON call without the call tags', () => {
    const reply =
      '```json\n{\n  "function": "convert_time",\n  "arguments": {\n    "to": "Dubai",\n    "from": "Delhi",\n    "time": "18:00"\n  }\n}\n```';
    expect(parseToolCalls(reply)).toEqual({
      kind: 'calls',
      calls: [
        {
          name: 'convert_time',
          arguments: { to: 'Dubai', from: 'Delhi', time: '18:00' },
        },
      ],
      text: '',
    });
  });

  it('leaves an answer that only quotes JSON among its words alone', () => {
    expect(
      parseToolCalls(
        'Send this body: {"name": "Ada", "arguments": {}} to the API.'
      )
    ).toEqual({ kind: 'none' });
  });

  it.each([
    [
      'broken JSON',
      '<tool_call>{"name": "calculate", "arguments": {</tool_call>',
    ],
    ['no function at all', '<tool_call>\ncalculate 2+2\n</tool_call>'],
    [
      'an invalid tool name',
      '<tool_call>\n<function=rm -rf>\n</function>\n</tool_call>',
    ],
    ['an empty call', '<tool_call></tool_call>'],
  ])('calls %s malformed', (_label, text) => {
    expect(parseToolCalls(text).kind).toBe('malformed');
  });
});

describe('withoutToolCallMarkup', () => {
  it('cuts the reply at the first call', () => {
    expect(withoutToolCallMarkup(`It is 391.\n${LFM_CALL}`)).toBe('It is 391.');
  });

  it('leaves a reply without a call unchanged', () => {
    expect(withoutToolCallMarkup('It is 391.')).toBe('It is 391.');
  });
});

const streamThrough = (chunks: string[]) => {
  const gate = createToolCallGate();
  const shown =
    chunks.map((chunk) => gate.push(chunk)).join('') + gate.finish();
  return { shown, sawToolCall: gate.sawToolCall() };
};

describe('createToolCallGate', () => {
  it('shows nothing of a tool call streamed token by token', () => {
    expect(
      streamThrough(['<', 'tool', '_call', '>\n<function=calc', 'ulate>'])
    ).toEqual({ shown: '', sawToolCall: true });
  });

  it('streams a plain answer unchanged', () => {
    expect(streamThrough(['The ', 'answer ', 'is 391.'])).toEqual({
      shown: 'The answer is 391.',
      sawToolCall: false,
    });
  });

  it('releases a held "<" once it turns out not to start a call', () => {
    expect(streamThrough(['2 ', '<', ' 3 is true'])).toEqual({
      shown: '2 < 3 is true',
      sawToolCall: false,
    });
  });

  it('holds leading whitespace so a call after a newline stays hidden', () => {
    expect(streamThrough(['\n', '\n', '<tool_call>'])).toEqual({
      shown: '',
      sawToolCall: true,
    });
  });

  it('shows the text before a call and hides the call itself', () => {
    expect(
      streamThrough(['Checking.', ' <tool', '_call>\n<function='])
    ).toEqual({
      shown: 'Checking. ',
      sawToolCall: true,
    });
  });

  it('releases a trailing partial marker at the end of the answer', () => {
    expect(streamThrough(['Use <tool'])).toEqual({
      shown: 'Use <tool',
      sawToolCall: false,
    });
  });
});

describe('a call written after the model thinks out loud inside an argument', () => {
  it('takes the call that follows the last closing think tag', () => {
    const written =
      '<tool_call>\n<function=find_in_page>\n<parameter=text>\nPage: open pull requests ... We need to open the repository page.</think><tool_call>\n<function=open_page>\n<parameter=target>\nhttps://github.com/o/r\n</parameter>\n</function>\n</tool_call>';
    expect(parseToolCalls(written)).toMatchObject({
      kind: 'calls',
      calls: [
        { name: 'open_page', arguments: { target: 'https://github.com/o/r' } },
      ],
    });
  });
});
