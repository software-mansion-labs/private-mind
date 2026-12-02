import { act, renderHook } from '@testing-library/react-native';
import { useVoiceRecorder } from '../hooks/read-aloud/useVoiceRecorder';
import { createVoiceRecording } from '../utils/read-aloud/custom-voice/voiceRecording';

jest.mock('../utils/read-aloud/custom-voice/voiceRecording', () => ({
  createVoiceRecording: jest.fn(),
}));

interface FakeRecording {
  start: jest.Mock;
  stop: jest.Mock;
  abort: jest.Mock;
  rejectStart: (error: Error) => void;
  resolveStart: () => void;
}

const fakeRecording = (): FakeRecording => {
  let rejectStart: (error: Error) => void = () => {};
  let resolveStart: () => void = () => {};
  const startPromise = new Promise<void>((resolve, reject) => {
    resolveStart = resolve;
    rejectStart = reject;
  });
  return {
    start: jest.fn(() => startPromise),
    stop: jest.fn(() => Promise.resolve(new Float32Array(3))),
    abort: jest.fn(() => Promise.resolve()),
    rejectStart,
    resolveStart,
  };
};

const mockCreate = createVoiceRecording as jest.Mock;

const setup = () => {
  const onClip = jest.fn();
  const onError = jest.fn();
  const view = renderHook(() => useVoiceRecorder({ onClip, onError }));
  return { onClip, onError, ...view };
};

beforeEach(() => {
  mockCreate.mockReset();
});

describe('useVoiceRecorder', () => {
  it('stops the recording and clears the active one even before start has resolved', async () => {
    const recording = fakeRecording();
    mockCreate.mockReturnValue(recording);
    const { result, onClip } = setup();
    act(() => {
      result.current.start();
    });
    expect(result.current.recording).toBe(true);
    await act(async () => {
      await result.current.stop();
    });
    expect(recording.stop).toHaveBeenCalledTimes(1);
    expect(result.current.recording).toBe(false);
    expect(onClip).toHaveBeenCalledTimes(1);
    recording.resolveStart();
  });

  it('aborts a recording whose start has not resolved and can record again', async () => {
    const first = fakeRecording();
    const second = fakeRecording();
    mockCreate.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const { result } = setup();
    act(() => {
      result.current.start();
    });
    await act(async () => {
      await result.current.abort();
    });
    expect(first.abort).toHaveBeenCalledTimes(1);
    expect(result.current.recording).toBe(false);
    act(() => {
      result.current.start();
    });
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(result.current.recording).toBe(true);
    second.resolveStart();
  });

  it('ignores a late start failure from a recorder that is no longer current', async () => {
    const first = fakeRecording();
    const second = fakeRecording();
    mockCreate.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const { result, onError } = setup();
    act(() => {
      result.current.start();
    });
    await act(async () => {
      await result.current.abort();
    });
    act(() => {
      result.current.start();
    });
    await act(async () => {
      first.rejectStart(new Error('late'));
    });
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.recording).toBe(true);
    second.resolveStart();
  });

  it('reports a start failure of the current recorder', async () => {
    const recording = fakeRecording();
    mockCreate.mockReturnValue(recording);
    const { result, onError } = setup();
    act(() => {
      result.current.start();
    });
    await act(async () => {
      recording.rejectStart(new Error('denied'));
    });
    expect(onError).toHaveBeenCalledWith('denied');
    expect(result.current.recording).toBe(false);
  });

  it('aborts on unmount and stays silent when start fails afterwards', async () => {
    const recording = fakeRecording();
    mockCreate.mockReturnValue(recording);
    const { result, onError, unmount } = setup();
    act(() => {
      result.current.start();
    });
    unmount();
    expect(recording.abort).toHaveBeenCalledTimes(1);
    await act(async () => {
      recording.rejectStart(new Error('late'));
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it('does not deliver a clip or an error after unmount', async () => {
    const recording = fakeRecording();
    let releaseStop: () => void = () => {};
    recording.stop.mockReturnValue(
      new Promise<Float32Array>((resolve) => {
        releaseStop = () => resolve(new Float32Array(3));
      })
    );
    mockCreate.mockReturnValue(recording);
    const { result, onClip, onError, unmount } = setup();
    act(() => {
      result.current.start();
    });
    let stopped: Promise<void> = Promise.resolve();
    act(() => {
      stopped = result.current.stop();
    });
    unmount();
    await act(async () => {
      releaseStop();
      await stopped;
    });
    expect(onClip).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    recording.resolveStart();
  });
});
