import { act, renderHook } from '@testing-library/react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useAttachmentPanel } from '../components/chat-screen/attachments/useAttachmentPanel';
import { DURATION } from '../components/chat-screen/attachments/constants';
import type { DocumentPickOutcome } from '../hooks/useAttachment';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  useSharedValue: (initial: number) => {
    let value = initial;
    return { get: () => value, set: (next: number) => (value = next) };
  },
  withSpring: (
    to: number,
    _config: unknown,
    onDone?: (finished: boolean) => void
  ) => {
    onDone?.(true);
    return to;
  },
  withTiming: (
    to: number,
    _config: unknown,
    onDone?: (finished: boolean) => void
  ) => {
    onDone?.(true);
    return to;
  },
  withDelay: (_delay: number, value: number) => value,
  withSequence: (...values: number[]) => values[values.length - 1],
}));

jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) =>
    fn(...args),
}));

jest.mock('../utils/Feedback', () => ({
  Feedback: new Proxy({}, { get: () => jest.fn() }),
}));

const openPanel = (
  onSelectFiles: () => Promise<DocumentPickOutcome> = () =>
    Promise.resolve('awaiting-download')
) => {
  const view = renderHook(() => useAttachmentPanel({ onSelectFiles }));
  act(() => view.result.current.onOverlayLayout());
  act(() => view.result.current.onPlusPress());
  act(() => {
    jest.advanceTimersByTime(DURATION.plusLead);
  });
  expect(view.result.current.mode).toBe('menu');
  jest.mocked(KeyboardController.setFocusTo).mockClear();
  return view;
};

describe('opening the attachment panel', () => {
  it('shows the menu on the press and counts each opening for the overlay', () => {
    const { result } = renderHook(() => useAttachmentPanel());
    const before = result.current.openCount;
    act(() => result.current.onPlusPress());
    expect(result.current.mode).toBe('menu');
    expect(result.current.openCount).toBe(before + 1);
  });

  it('opens from the plus target over the overlay once the panel has closed', () => {
    const { result } = renderHook(() => useAttachmentPanel());
    act(() => result.current.onOverlayLayout());
    act(() => result.current.onPlusPress());
    act(() => result.current.dismiss());
    let opened = false;
    act(() => {
      opened = result.current.openFromPlusTarget();
    });
    expect(opened).toBe(true);
    expect(result.current.mode).toBe('menu');
  });

  it('leaves the plus target to close an open menu on release', () => {
    const { result } = renderHook(() => useAttachmentPanel());
    act(() => result.current.onOverlayLayout());
    act(() => result.current.onPlusPress());
    let opened = true;
    act(() => {
      opened = result.current.openFromPlusTarget();
    });
    expect(opened).toBe(false);
  });

  it('closes on a second press', () => {
    const { result } = renderHook(() => useAttachmentPanel());
    act(() => result.current.onOverlayLayout());
    act(() => result.current.onPlusPress());
    act(() => result.current.onPlusPress());
    expect(result.current.mode).toBe('closed');
  });
});

describe('closing the attachment panel', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('gives the keyboard back to the composer when the user closes it', () => {
    const { result } = openPanel();
    act(() => result.current.dismiss());
    expect(result.current.mode).toBe('closed');
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith('current');
  });

  it('keeps the keyboard down when another sheet takes over the screen', () => {
    const { result } = openPanel();
    act(() => result.current.dismissWithoutRefocus());
    expect(result.current.mode).toBe('closed');
    expect(KeyboardController.setFocusTo).not.toHaveBeenCalled();
  });

  it('refocuses again on the next ordinary close after a hand-off', () => {
    const { result } = openPanel();
    act(() => result.current.dismissWithoutRefocus());
    act(() => result.current.onPlusPress());
    act(() => {
      jest.advanceTimersByTime(DURATION.plusLead);
    });
    act(() => result.current.dismiss());
    expect(KeyboardController.setFocusTo).toHaveBeenCalledTimes(1);
  });

  it('keeps the keyboard down when Files hands over to the document model download', async () => {
    const { result } = openPanel();
    await act(async () => {
      result.current.onMenuAction('files');
    });
    expect(result.current.mode).toBe('closed');
    expect(KeyboardController.setFocusTo).not.toHaveBeenCalled();
  });

  it('gives the keyboard back after a document was picked', async () => {
    const { result } = openPanel(() => Promise.resolve('picked'));
    await act(async () => {
      result.current.onMenuAction('files');
    });
    expect(result.current.mode).toBe('closed');
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith('current');
  });
});
