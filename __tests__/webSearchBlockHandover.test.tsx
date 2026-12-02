import React from 'react';
import { render, act, fireEvent } from '@testing-library/react-native';
import { type WebSearchTraceEntry } from '../store/webSearchStore';
import { type SourceDocument } from '../database/chatRepository';
import { type Row } from '../components/chat-screen/webSearchTrace';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

const mockSheet = {
  mounts: 0,
  present: jest.fn(),
  dismiss: jest.fn(),
  lastRows: [] as Row[],
  lastTitle: '',
  lastOnOpenChallenge: (() => {}) as () => void,
};

jest.mock('../components/chat-screen/WebSearchSheet', () => {
  const { createElement, useEffect, useImperativeHandle } = require('react');
  const { View } = require('react-native');
  return function WebSearchSheetMock({
    ref,
    rows,
    title,
    onOpenChallenge,
  }: {
    ref: unknown;
    rows: Row[];
    title: string;
    onOpenChallenge: () => void;
  }) {
    useImperativeHandle(ref, () => ({
      present: mockSheet.present,
      dismiss: mockSheet.dismiss,
    }));
    useEffect(() => {
      mockSheet.mounts += 1;
    }, []);
    mockSheet.lastRows = rows;
    mockSheet.lastTitle = title;
    mockSheet.lastOnOpenChallenge = onOpenChallenge;
    return createElement(View, { testID: 'web-search-sheet' });
  };
});

import WebSearchBlock from '../components/chat-screen/WebSearchBlock';
import { useWebSearchStore } from '../store/webSearchStore';

const ev = (over: Partial<WebSearchTraceEntry>): WebSearchTraceEntry => ({
  id: 0,
  type: 'searching',
  ...over,
});

const src = (over: Partial<SourceDocument> = {}): SourceDocument => ({
  name: 'Result',
  ...over,
});

const liveTrace: WebSearchTraceEntry[] = [
  ev({ id: 1, type: 'objectives' }),
  ev({ id: 2, type: 'searching', query: 'population of Warsaw' }),
  ev({
    id: 3,
    type: 'found',
    url: 'https://en.wikipedia.org/wiki/Warsaw',
    host: 'en.wikipedia.org',
  }),
  ev({ id: 4, type: 'reading' }),
];

const savedResults: SourceDocument[] = [
  src({
    name: 'Warsaw',
    url: 'https://en.wikipedia.org/wiki/Warsaw',
    sourceQuery: 'population of Warsaw',
    read: true,
    used: true,
  }),
];

const renderLive = () =>
  render(<WebSearchBlock isSearching trace={liveTrace} results={[]} />);

describe('the web search line and its details sheet', () => {
  beforeEach(() => {
    mockSheet.mounts = 0;
    mockSheet.present.mockClear();
    mockSheet.dismiss.mockClear();
    act(() => {
      useWebSearchStore.setState({
        webSearchTrace: [],
        challengeActive: false,
      });
    });
  });

  it('shows only the title line in the chat while searching', () => {
    const view = renderLive();

    expect(view.getByTestId('web-search-title').props.children).toBe(
      'Searching the web…'
    );
    expect(view.queryByText('population of Warsaw')).toBeNull();
  });

  it('opens the sheet with every trace row when the line is pressed', () => {
    const view = renderLive();

    fireEvent.press(view.getByTestId('web-search-block'));

    expect(mockSheet.present).toHaveBeenCalledTimes(1);
    expect(mockSheet.lastRows.length).toBeGreaterThan(0);
    expect(mockSheet.lastTitle).toBe('Searching the web…');
  });

  it('keeps the same sheet mounted when the turn finishes', () => {
    const view = renderLive();
    const mountsWhileLive = mockSheet.mounts;
    expect(mountsWhileLive).toBe(1);

    view.rerender(
      <WebSearchBlock isSearching={false} trace={[]} results={savedResults} />
    );

    expect(mockSheet.mounts).toBe(mountsWhileLive);
    expect(mockSheet.lastTitle).toBe('Searched the web');
    expect(mockSheet.lastRows.length).toBeGreaterThan(0);
  });

  it('closes the sheet before opening a verification challenge', () => {
    const openChallenge = jest.fn();
    useWebSearchStore.setState({ openChallenge });
    renderLive();

    act(() => mockSheet.lastOnOpenChallenge());

    expect(mockSheet.dismiss).toHaveBeenCalledTimes(1);
    expect(openChallenge).toHaveBeenCalledTimes(1);
  });
});
