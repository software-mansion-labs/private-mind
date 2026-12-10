import React from 'react';
import { render, screen } from '@testing-library/react-native';
import ToolUseRows from '../components/chat-screen/ToolUseRows';

jest.mock('../assets/icons/puzzle.svg', () => 'PuzzleIcon');

describe('ToolUseRows', () => {
  it('names each tool the answer used, with what it was given', () => {
    render(
      <ToolUseRows
        uses={[
          {
            name: 'calculate',
            label: 'Calculated',
            argument: '17*23',
            status: 'ok',
            ms: 1,
          },
          {
            name: 'get_current_datetime',
            label: 'Checked the date and time',
            status: 'ok',
            ms: 1,
          },
        ]}
      />
    );

    expect(screen.getByText('Calculated: 17*23')).toBeTruthy();
    expect(screen.getByText('Checked the date and time')).toBeTruthy();
  });

  it('shows a tool still running and one that failed', () => {
    render(
      <ToolUseRows
        uses={[
          {
            name: 'web_search',
            label: 'Searched the web',
            argument: 'zloty rate',
            status: 'running',
            ms: 0,
          },
          {
            name: 'get_device_status',
            label: 'Checked this phone',
            status: 'error',
            ms: 3,
          },
        ]}
      />
    );

    expect(screen.getByText('Searched the web: zloty rate…')).toBeTruthy();
    expect(screen.getByText('Checked this phone (failed)')).toBeTruthy();
  });

  it('renders nothing for an answer that used no tool', () => {
    render(<ToolUseRows uses={undefined} />);
    expect(screen.queryByTestId('tool-use-rows')).toBeNull();
  });
});
