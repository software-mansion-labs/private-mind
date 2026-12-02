import React, { createRef } from 'react';
import { TextInput } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import ReadAloudLanguageSheet from '../components/bottomSheets/ReadAloudLanguageSheet';
import { READ_ALOUD_LANGUAGES } from '../constants/read-aloud';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('../components/bottomSheets/BackDismissibleSheetModal', () => {
  const { View } = require('react-native');
  return ({ children }: { children: React.ReactNode }) => (
    <View>{children}</View>
  );
});

jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = require('react-native');
  return { BottomSheetScrollView: View };
});

const renderSheet = (onSelect = jest.fn()) => {
  const ref = createRef<BottomSheetModal>();
  const dismiss = jest.fn();
  (ref as { current: unknown }).current = { dismiss };
  render(
    <ReadAloudLanguageSheet
      bottomSheetModalRef={ref}
      language="en"
      onSelect={onSelect}
    />
  );
  return { onSelect, dismiss };
};

const languageRow = (name: RegExp) => screen.getByRole('radio', { name });

describe('ReadAloudLanguageSheet', () => {
  it('lists every language as a plain list with no search field', () => {
    renderSheet();
    expect(screen.getAllByRole('radio')).toHaveLength(
      READ_ALOUD_LANGUAGES.length
    );
    expect(screen.UNSAFE_queryAllByType(TextInput)).toHaveLength(0);
    expect(screen.getByText('Deutsch')).toBeTruthy();
  });

  it('names each language only in that language', () => {
    renderSheet();
    expect(screen.getByText('Polski')).toBeTruthy();
    expect(screen.queryByText(/German|Polish|Spanish/)).toBeNull();
  });

  it('checks the current language only', () => {
    renderSheet();
    expect(languageRow(/^English/).props.accessibilityState).toMatchObject({
      selected: true,
      checked: true,
    });
    expect(languageRow(/Deutsch/).props.accessibilityState).toMatchObject({
      selected: false,
    });
    expect(screen.getAllByTestId('read-aloud-language-check')).toHaveLength(1);
  });

  it('hands back the picked language and closes', () => {
    const { onSelect, dismiss } = renderSheet();
    fireEvent.press(languageRow(/Deutsch/));
    expect(onSelect).toHaveBeenCalledWith('de');
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
