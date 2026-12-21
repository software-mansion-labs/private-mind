import { act, renderHook } from '@testing-library/react-native';
import { useReadAloudDiskUsage } from '../hooks/read-aloud/useReadAloudDiskUsage';
import { readAloudDiskBytes } from '../utils/read-aloud/readAloudModelFiles';

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
  readAloudDiskBytes: jest.fn(),
}));

const mockMeasure = readAloudDiskBytes as jest.Mock;

const pending = () => {
  let resolve: (bytes: number) => void = () => {};
  const promise = new Promise<number>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe('useReadAloudDiskUsage', () => {
  beforeEach(() => mockMeasure.mockReset());

  it('reports the measured size', async () => {
    mockMeasure.mockResolvedValue(500);
    const { result } = renderHook(() => useReadAloudDiskUsage('a'));
    await act(async () => {});
    expect(result.current.bytes).toBe(500);
  });

  it('keeps the newer size when an older measurement lands last', async () => {
    const first = pending();
    const second = pending();
    mockMeasure
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result, rerender } = renderHook(
      ({ key }: { key: string }) => useReadAloudDiskUsage(key),
      { initialProps: { key: 'a' } }
    );
    rerender({ key: 'b' });
    await act(async () => {
      second.resolve(0);
    });
    await act(async () => {
      first.resolve(900);
    });
    expect(result.current.bytes).toBe(0);
  });

  it('does not set state after unmount', async () => {
    const slow = pending();
    mockMeasure.mockReturnValue(slow.promise);
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useReadAloudDiskUsage('a'));
    unmount();
    await act(async () => {
      slow.resolve(1);
    });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
