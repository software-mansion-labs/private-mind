import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import DeviceInfo from 'react-native-device-info';
import { StyleSheet } from 'react-native';
import SettingsRowGroup from '../components/settings/SettingsRowGroup';
import { ContextSizeSelector } from '../components/settings/ContextSizeSelector';
import { ContextSizeSettingRow } from '../components/settings/ContextSizeSettingRow';
import { useSettingsStore } from '../store/settingsStore';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

jest.mock('../utils/Feedback', () => ({
  Feedback: { toggleOn: jest.fn(), toggleOff: jest.fn() },
}));

const GB = 1024 * 1024 * 1024;
const mockTotalMemory = DeviceInfo.getTotalMemorySync as jest.Mock;

const phoneWith = (ramGB: number) =>
  mockTotalMemory.mockReturnValue(ramGB * GB);

beforeEach(() => {
  phoneWith(11.3);
  useSettingsStore.setState({ conversationMemory: 'auto' });
});

describe('ContextSizeSelector', () => {
  it('is a radio group with four radios', () => {
    render(<ContextSizeSelector />);
    const group = screen.getByTestId('context-size-group');
    expect(group.props.accessibilityRole).toBe('radiogroup');
    expect(group.props.accessibilityLabel).toBe('Context size');
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('marks the stored level as checked', () => {
    useSettingsStore.setState({ conversationMemory: 'low' });
    render(<ContextSizeSelector />);
    expect(
      screen.getByTestId('context-size-low').props.accessibilityState.checked
    ).toBe(true);
    expect(
      screen.getByTestId('context-size-auto').props.accessibilityState.checked
    ).toBe(false);
  });

  it('writes the pick to the store straight away', () => {
    render(<ContextSizeSelector />);
    fireEvent.press(screen.getByTestId('context-size-high'));
    expect(useSettingsStore.getState().conversationMemory).toBe('high');
  });

  it('follows the store when another entry point changes it', () => {
    render(<ContextSizeSelector />);
    act(() => {
      useSettingsStore.getState().setConversationMemory('low');
    });
    expect(
      screen.getByTestId('context-size-low').props.accessibilityState.checked
    ).toBe(true);
  });

  it('shows what each level gives on this phone', () => {
    render(<ContextSizeSelector />);
    expect(screen.getByTestId('model-badge-2k')).toBeTruthy();
    expect(screen.getByTestId('model-badge-4k')).toBeTruthy();
    expect(screen.getByTestId('model-badge-8k')).toBeTruthy();
    expect(screen.queryByTestId('context-size-auto-note')).toBeNull();
  });

  it('puts the badge on the label line and none on Auto', () => {
    render(<ContextSizeSelector />);
    expect(screen.getAllByTestId(/^model-badge-/)).toHaveLength(3);
  });

  it('keeps the badge when a row is selected and shows the check beside it', () => {
    useSettingsStore.setState({ conversationMemory: 'low' });
    render(<ContextSizeSelector />);
    expect(screen.getByTestId('model-badge-2k')).toBeTruthy();
    expect(screen.getByTestId('context-size-low-check')).toBeTruthy();
  });

  it('hides the separators next to the selected manual row only', () => {
    useSettingsStore.setState({ conversationMemory: 'medium' });
    const view = render(<ContextSizeSelector />);
    const groups = view.UNSAFE_getAllByType(SettingsRowGroup);
    expect(groups[0].props.selectedIndex).toBeUndefined();
    expect(groups[1].props.selectedIndex).toBe(1);
  });

  it('has no selected index in the manual group while Auto is chosen', () => {
    const view = render(<ContextSizeSelector />);
    expect(
      view.UNSAFE_getAllByType(SettingsRowGroup)[1].props.selectedIndex
    ).toBeUndefined();
  });

  it('draws Auto and the manual sizes as two grouped surfaces', () => {
    const view = render(<ContextSizeSelector />);
    const groups = view.UNSAFE_getAllByType(SettingsRowGroup);
    expect(groups).toHaveLength(2);
  });

  it('tints the selected row without touching the others', () => {
    useSettingsStore.setState({ conversationMemory: 'medium' });
    render(<ContextSizeSelector />);
    const flat = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(id).props.style);
    expect(flat('context-size-medium').backgroundColor).toBeTruthy();
    expect(flat('context-size-low').backgroundColor).toBeUndefined();
    expect(flat('context-size-auto').backgroundColor).toBeUndefined();
  });

  it('marks the selected option with a trailing check and no other', () => {
    useSettingsStore.setState({ conversationMemory: 'medium' });
    render(<ContextSizeSelector />);
    expect(screen.getByTestId('context-size-medium-check')).toBeTruthy();
    expect(screen.queryByTestId('context-size-auto-check')).toBeNull();
    expect(screen.queryByTestId('context-size-high-check')).toBeNull();
  });

  it('draws Auto on its own, then a Manual group', () => {
    render(<ContextSizeSelector />);
    expect(screen.getByText('Manual')).toBeTruthy();
  });

  it('lists the radios Auto, Low, Medium, High in order', () => {
    render(<ContextSizeSelector />);
    expect(
      screen
        .getAllByRole('radio')
        .map((radio) => radio.props.accessibilityLabel)
    ).toEqual(['Auto', 'Low', 'Medium', 'High']);
  });

  it('writes Medium to the store', () => {
    render(<ContextSizeSelector />);
    fireEvent.press(screen.getByTestId('context-size-medium'));
    expect(useSettingsStore.getState().conversationMemory).toBe('medium');
  });

  it('disables Medium and High on a 4 GB phone', () => {
    phoneWith(4);
    render(<ContextSizeSelector />);
    for (const level of ['medium', 'high']) {
      expect(
        screen.getByTestId(`context-size-${level}`).props.accessibilityState
          .disabled
      ).toBe(true);
    }
  });

  it('disables High on a 4 GB phone and shows a stored High as Auto', () => {
    phoneWith(4);
    useSettingsStore.setState({ conversationMemory: 'high' });
    render(<ContextSizeSelector />);
    expect(
      screen.getByTestId('context-size-high').props.accessibilityState.disabled
    ).toBe(true);
    expect(
      screen.getByTestId('context-size-auto').props.accessibilityState.checked
    ).toBe(true);
    fireEvent.press(screen.getByTestId('context-size-high'));
    expect(useSettingsStore.getState().conversationMemory).toBe('high');
  });

  it('disables High on a 6 GB phone, where it would equal Medium', () => {
    phoneWith(6);
    render(<ContextSizeSelector />);
    expect(
      screen.getByTestId('context-size-high').props.accessibilityState.disabled
    ).toBe(true);
    expect(screen.getByTestId('context-size-high-note')).toHaveTextContent(
      /High is not available on/
    );
    expect(screen.queryByText(/Same as Medium/)).toBeNull();
  });

  it('ignores presses while disabled for a running generation', () => {
    render(<ContextSizeSelector disabled />);
    expect(
      screen.getByTestId('context-size-low').props.accessibilityState.disabled
    ).toBe(true);
    fireEvent.press(screen.getByTestId('context-size-low'));
    expect(useSettingsStore.getState().conversationMemory).toBe('auto');
  });
});

describe('both entry points share one stored value', () => {
  it('shows the saved level in the settings row after the selector changes it', () => {
    render(
      <>
        <ContextSizeSettingRow />
        <ContextSizeSelector testIDPrefix="composer" />
      </>
    );
    expect(screen.getByTestId('settings-context-size-value')).toHaveTextContent(
      'Auto'
    );
    fireEvent.press(screen.getByTestId('composer-low'));
    expect(screen.getByTestId('settings-context-size-value')).toHaveTextContent(
      'Low'
    );
    expect(useSettingsStore.getState().conversationMemory).toBe('low');
  });

  it('shows a stored High as Auto on a phone that cannot honour it', () => {
    phoneWith(4);
    useSettingsStore.setState({ conversationMemory: 'high' });
    render(<ContextSizeSettingRow />);
    expect(screen.getByTestId('settings-context-size-value')).toHaveTextContent(
      'Auto'
    );
  });
});
