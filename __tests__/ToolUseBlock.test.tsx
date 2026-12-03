import React from 'react';
import { render, screen, within } from '@testing-library/react-native';
import ToolUseBlock from '../components/chat-screen/ToolUseBlock';
import {
  toolUseRows,
  toolUseTitle,
} from '../components/chat-screen/toolUseTrace';
import type { ToolUseStat } from '../database/chatRepository';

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

describe('tool use rows', () => {
  it('marks finished tools done and turns failures and cancels into notes', () => {
    expect(
      toolUseRows([
        use({}),
        use({ name: 'calculate', label: 'Calculated', status: 'error' }),
        use({
          name: 'send_message',
          label: 'Text message',
          status: 'cancelled',
        }),
      ])
    ).toEqual([
      {
        type: 'step',
        key: 'read_calendar-0',
        label: 'Checked the calendar',
        done: true,
      },
      {
        type: 'note',
        key: 'calculate-1',
        label: 'Calculated — failed',
        tone: 'warn',
      },
      {
        type: 'note',
        key: 'send_message-2',
        label: 'Text message — cancelled',
        tone: 'muted',
      },
    ]);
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
