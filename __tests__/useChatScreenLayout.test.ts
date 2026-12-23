import { act, renderHook } from '@testing-library/react-native';
import { useChatScreenLayout } from '../components/chat-screen/useChatScreenLayout';

const layoutFor = (isEmpty: boolean) =>
  renderHook(() => useChatScreenLayout({ isEmpty, headerHeight: 103 })).result
    .current;

describe('useChatScreenLayout', () => {
  it('knows the screen size on a remount, so the heading never skips a frame', () => {
    const { result } = renderHook(() =>
      useChatScreenLayout({ isEmpty: true, headerHeight: 103 })
    );
    (result.current.rootRef as { current: unknown }).current = {
      measureInWindow: (
        callback: (x: number, y: number, w: number, h: number) => void
      ) => callback(0, 0, 402, 874),
    };
    act(() => result.current.handleRootLayout());

    expect(layoutFor(true).rootFrame.height).toBe(874);
  });
});
