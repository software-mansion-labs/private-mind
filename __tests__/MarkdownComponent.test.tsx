import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

const mockStreamed = { selectable: undefined as boolean | undefined };

jest.mock('react-native-streamdown', () => ({
  StreamdownText: ({ selectable }: { selectable: boolean }) => {
    mockStreamed.selectable = selectable;
    return null;
  },
}));

jest.mock('react-native-enriched-markdown', () => ({
  EnrichedMarkdownText: () => null,
}));

import MarkdownComponent from '../components/chat-screen/MarkdownComponent';

describe('streamed markdown selection', () => {
  it('keeps text unselectable while it streams so Android does not scroll back to the selection', () => {
    render(<MarkdownComponent text="partial" streaming />);

    expect(mockStreamed.selectable).toBe(false);
  });

  it('makes the text selectable once streaming ends', () => {
    const view = render(<MarkdownComponent text="partial" streaming />);

    view.rerender(<MarkdownComponent text="partial done" streaming={false} />);

    expect(mockStreamed.selectable).toBe(true);
  });
});
