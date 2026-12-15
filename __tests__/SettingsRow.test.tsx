import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { SettingsRow } from '../components/settings/SettingsRow';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable } = require('react-native');
  return { Pressable };
});

const rowChildren = (view: ReturnType<typeof render>) => {
  const tree = view.toJSON() as { children: unknown[] };
  return tree.children;
};

describe('SettingsRow detail', () => {
  it('renders no bare string for an empty detail', () => {
    const view = render(
      <SettingsRow label="Row" detail="" onPress={jest.fn()} />
    );
    expect(
      rowChildren(view).filter((child) => typeof child === 'string')
    ).toEqual([]);
    expect(rowChildren(view)).toHaveLength(1);
  });

  it('renders the detail when there is one', () => {
    render(<SettingsRow label="Row" detail="Change" onPress={jest.fn()} />);
    expect(screen.getByText('Change')).toBeTruthy();
  });

  it('exposes expanded and selected states', () => {
    render(<SettingsRow label="Row" expanded selected onPress={jest.fn()} />);
    expect(screen.getByRole('button').props.accessibilityState).toMatchObject({
      expanded: true,
      selected: true,
    });
  });
});
