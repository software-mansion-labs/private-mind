import React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { renderHook } from '@testing-library/react-native';
import ModelFamilyTile, {
  useFamilyTileTopOffset,
} from '../components/model-hub/ModelFamilyTile';
import { UNKNOWN_FAMILY_COLOR } from '../constants/model-families';
import { testTheme } from './helpers/renderWithTheme';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

let mockFontScale = 1;
jest.mock('../hooks/useCappedFontScale', () => ({
  useCappedFontScale: () => mockFontScale,
}));

const tileStyle = () =>
  StyleSheet.flatten(
    screen.getByTestId('model-family-tile', { includeHiddenElements: true })
      .props.style
  );

const iconWidth = () =>
  screen.getByTestId('model-family-icon', { includeHiddenElements: true }).props
    .width;

describe('ModelFamilyTile', () => {
  beforeEach(() => {
    mockFontScale = 1;
  });

  it('draws the icon with no tile, in a box the size of the old tile', () => {
    render(<ModelFamilyTile family="Qwen 2.5" size="list" />);

    expect(tileStyle().backgroundColor).toBe('transparent');
    expect(tileStyle().width).toBe(40);
  });

  it('drops the tile and draws the icon at the size it is given', () => {
    render(<ModelFamilyTile family="Gemma 4" size="badge" bareIconSize={14} />);

    expect(tileStyle().backgroundColor).toBe('transparent');
    expect(tileStyle().width).toBe(14);
    expect(iconWidth()).toBe(14);
  });

  it('shrinks an oversized mark inside an unchanged box', () => {
    render(<ModelFamilyTile family="LFM 3" size="badge" bareIconSize={14} />);

    expect(tileStyle().width).toBe(14);
    expect(iconWidth()).toBeLessThan(14);
  });

  it('keeps the default top offset at the default text size', () => {
    const { result } = renderHook(() => useFamilyTileTopOffset('list', 2));

    expect(result.current).toBe(2);
  });

  it('moves the tile so its centre scales with the text it sits beside', () => {
    mockFontScale = 1.5;
    const { result } = renderHook(() => useFamilyTileTopOffset('list', 2));

    expect(result.current + 40 / 2).toBe((2 + 40 / 2) * 1.5);
  });

  it('keeps the tile at its size when the text grows', () => {
    mockFontScale = 1.5;
    render(<ModelFamilyTile family="Qwen 2.5" size="list" />);

    expect(tileStyle().width).toBe(40);
  });

  it('keeps the coloured letter tile for a family without an icon, even without a tile requested', () => {
    render(<ModelFamilyTile family="Phi 4" size="badge" bareIconSize={14} />);

    expect(tileStyle().backgroundColor).toBe(
      testTheme.label[UNKNOWN_FAMILY_COLOR].background
    );
    expect(screen.getByText('P', { includeHiddenElements: true })).toBeTruthy();
  });
});
