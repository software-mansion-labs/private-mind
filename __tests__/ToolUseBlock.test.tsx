import React from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import ToolUseBlock from '../components/chat-screen/ToolUseBlock';
import ToolUseSheet from '../components/chat-screen/ToolUseSheet';
import {
  missingAccessOf,
  toolSheetTitle,
  toolUseTitle,
} from '../components/chat-screen/toolUseTrace';
import type { ToolUseStat } from '../database/chatRepository';
import { openAccessSettings } from '../utils/tools/deviceAccess';

jest.mock('../utils/tools/deviceAccess', () => ({
  openAccessSettings: jest.fn(async () => undefined),
}));

jest.mock('../components/chat-screen/activity/ActivityAnimation', () => {
  const { View } = require('react-native');
  return () => <View testID="tool-use-activity" />;
});

const use = (overrides: Partial<ToolUseStat>): ToolUseStat => ({
  name: 'read_calendar',
  label: 'Checked the calendar',
  status: 'ok',
  ms: 1,
  ...overrides,
});

describe('tool use title', () => {
  it('names the one tool the answer used, with what it was given', () => {
    expect(toolUseTitle([use({ argument: '2026-12-04' })])).toBe(
      'Checked the calendar: 2026-12-04'
    );
  });

  it('follows the tool that is running', () => {
    expect(
      toolUseTitle([
        use({}),
        use({ name: 'send_message', label: 'Text message', status: 'running' }),
      ])
    ).toBe('Text message…');
  });

  it('counts the tools once more than one has finished', () => {
    expect(toolUseTitle([use({}), use({ name: 'send_message' })])).toBe(
      'Used 2 tools'
    );
  });

  it('says when the one action was cancelled', () => {
    expect(
      toolUseTitle([
        use({
          name: 'call_phone',
          label: 'Call',
          argument: 'Ania',
          status: 'cancelled',
        }),
      ])
    ).toBe('Call: Ania (cancelled)');
  });
});

describe('tool use sheet', () => {
  it('titles the sheet by how many tools the answer used', () => {
    expect(toolSheetTitle([use({})])).toBe('Tool used for this answer');
    expect(toolSheetTitle([use({}), use({ name: 'calculate' })])).toBe(
      '2 tools used for this answer'
    );
  });

  it('gives each tool its own title, what it was given, its outcome and what it returned', () => {
    render(
      <ToolUseSheet
        title="Tool used for this answer"
        uses={[
          use({
            argument: 'tomorrow',
            detail: 'Tuesday, 8 December 2026:\n- 09:00–09:15: Standup',
          }),
          use({
            name: 'send_message',
            label: 'Text message',
            status: 'cancelled',
            detail: 'You tapped Cancel, so nothing was done.',
          }),
        ]}
      />
    );
    const [calendar, message] = screen.getAllByTestId('tool-use-row');
    expect(within(calendar).getByText('Checked the calendar')).toBeTruthy();
    expect(within(calendar).getByText('tomorrow')).toBeTruthy();
    expect(within(calendar).getByText('Done')).toBeTruthy();
    fireEvent.press(within(calendar).getByText('Result'));
    expect(
      within(calendar).getByText(
        'Tuesday, 8 December 2026:\n- 09:00–09:15: Standup'
      )
    ).toBeTruthy();
    expect(within(message).getByText('Cancelled')).toBeTruthy();
  });

  it('keeps the reasoning and the result folded until the user opens them', () => {
    render(
      <ToolUseSheet
        title="Tool used for this answer"
        uses={[
          use({
            reasoning: 'The user asks about tomorrow.',
            detail: 'Tuesday, 8 December 2026:\n- 09:00–09:15: Standup',
          }),
        ]}
        answerReasoning="One event, so I list it."
      />
    );
    expect(screen.queryByText('The user asks about tomorrow.')).toBeNull();
    expect(screen.queryByText(/Standup/)).toBeNull();
    expect(screen.queryByText('One event, so I list it.')).toBeNull();

    fireEvent.press(screen.getByText('Reasoning'));
    expect(screen.getByText('The user asks about tomorrow.')).toBeTruthy();
    expect(screen.queryByText(/Standup/)).toBeNull();

    fireEvent.press(screen.getByText('Reasoning'));
    expect(screen.queryByText('The user asks about tomorrow.')).toBeNull();
  });
});

describe('missing access', () => {
  it('asks once per kind of access, whatever number of tools hit it', () => {
    expect(
      missingAccessOf([
        use({ status: 'error', access: 'calendar' }),
        use({ name: 'find_contact', status: 'error', access: 'contacts' }),
        use({ status: 'error', access: 'calendar' }),
        use({ name: 'calculate' }),
      ])
    ).toEqual(['calendar', 'contacts']);
  });

  it('shows an Open Settings card under the answer that opens the phone settings', () => {
    render(
      <ToolUseBlock uses={[use({ status: 'error', access: 'calendar' })]} />
    );
    const card = screen.getByTestId('tool-access-card-calendar');
    expect(within(card).getByText('Calendar access is off')).toBeTruthy();
    fireEvent.press(within(card).getByText('Open Settings'));
    expect(openAccessSettings).toHaveBeenCalledWith('calendar');
  });
});

describe('ToolUseBlock', () => {
  it('shows one line that opens the details, like thinking and web search', () => {
    render(<ToolUseBlock uses={[use({ argument: '2026-12-04' })]} />);
    expect(screen.getByTestId('tool-use-title').props.children).toBe(
      'Checked the calendar: 2026-12-04'
    );
    expect(
      within(screen.getByTestId('tool-use-block')).queryByTestId(
        'tool-use-activity'
      )
    ).toBeNull();
  });

  it('animates while a tool runs', () => {
    render(<ToolUseBlock uses={[use({ status: 'running' })]} />);
    expect(
      within(screen.getByTestId('tool-use-block')).getByTestId(
        'tool-use-activity'
      )
    ).toBeTruthy();
  });

  it('renders nothing for an answer that used no tool', () => {
    render(<ToolUseBlock uses={undefined} />);
    expect(screen.queryByTestId('tool-use-block')).toBeNull();
  });
});
