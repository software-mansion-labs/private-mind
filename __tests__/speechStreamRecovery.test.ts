import { renderHook, act, waitFor } from '@testing-library/react-native';
import { createWhisperSpeechToText } from 'react-native-executorch';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import { useSTTStore } from '../store/sttStore';
import { useSpeechInput } from '../hooks/useSpeechInput';
import * as audioApi from 'react-native-audio-api';
import { AudioManager } from 'react-native-audio-api';

const makeModule = () => {
  let requestStop = () => {};
  const module = {
    heardBeforeStop: [] as string[],
    finishing: Promise.resolve(),
    stream: jest.fn(async function* (): AsyncGenerator<string> {
      const stopped = new Promise<void>((resolve) => {
        requestStop = resolve;
      });
      yield* module.heardBeforeStop;
      await stopped;
      await module.finishing;
    }),
    streamStop: jest.fn(() => requestStop()),
    dispose: jest.fn(),
  };
  return module;
};

let sttModule: ReturnType<typeof makeModule>;

const readAll = async (transcript: AsyncGenerator<unknown>) => {
  for await (const _ of transcript);
};

beforeEach(() => {
  jest.clearAllMocks();
  sttModule = makeModule();
  (createWhisperSpeechToText as jest.Mock).mockResolvedValue(sttModule);
  (ResourceFetcher.fetch as jest.Mock).mockResolvedValue([
    'file:///whisper.pte',
    'file:///tokenizer.json',
    'file:///vad.pte',
  ]);
  useSTTStore.setState({
    module: null,
    isReady: false,
    isLoading: false,
    loadProgress: 0,
    streamEnd: null,
  });
});

describe('speech input after a transcript is abandoned', () => {
  it('closes the stream left open before opening the next one', async () => {
    const first = renderHook(() => useSpeechInput());
    await act(async () => {
      readAll((await first.result.current.start())!);
    });
    expect(useSTTStore.getState().streamEnd).not.toBeNull();
    first.unmount();

    const second = renderHook(() => useSpeechInput());
    await act(async () => {
      await second.result.current.start();
    });

    expect(sttModule.streamStop).toHaveBeenCalledTimes(1);
    expect(sttModule.stream).toHaveBeenCalledTimes(2);
  });

  it('gives up a module whose stream refuses to open, so the next try reloads', async () => {
    const { result } = renderHook(() => useSpeechInput());
    sttModule.stream.mockImplementation(async function* () {
      yield* [];
      throw new Error('Streaming is already in progress!');
    });

    await act(async () => {
      const transcript = (await result.current.start())!;
      await expect(transcript.next()).rejects.toThrow(
        'Streaming is already in progress!'
      );
    });

    expect(useSTTStore.getState().module).toBeNull();
    expect(useSTTStore.getState().isReady).toBe(false);
    expect(sttModule.dispose).toHaveBeenCalledTimes(1);
  });

  it('releases a given-up module only after its stream has ended', async () => {
    let endStream!: () => void;
    useSTTStore.setState({ module: sttModule as never });
    useSTTStore.getState().trackStream(
      new Promise<void>((resolve) => {
        endStream = resolve;
      })
    );

    useSTTStore.getState().discardModule();
    await Promise.resolve();
    expect(sttModule.dispose).not.toHaveBeenCalled();

    endStream();
    await waitFor(() => expect(sttModule.dispose).toHaveBeenCalledTimes(1));
  });

  it('leaves no stream marked open once the recorder is abandoned', async () => {
    const { result } = renderHook(() => useSpeechInput());
    await act(async () => {
      const transcript = (await result.current.start())!;
      const reading = transcript.next();
      result.current.abandon();
      await reading;
      await transcript.return();
    });

    expect(sttModule.streamStop).toHaveBeenCalledTimes(1);
    expect(useSTTStore.getState().streamEnd).toBeNull();
  });

  it('opens the next stream only once the abandoned one has finished', async () => {
    let finishNatively!: () => void;
    sttModule.finishing = new Promise((resolve) => {
      finishNatively = resolve;
    });
    sttModule.heardBeforeStop = ['hello'];
    const first = renderHook(() => useSpeechInput());
    await act(async () => {
      const transcript = (await first.result.current.start())!;
      for await (const _ of transcript) break;
    });
    act(() => first.result.current.abandon());
    first.unmount();

    const second = renderHook(() => useSpeechInput());
    let secondStart!: Promise<unknown>;
    await act(async () => {
      secondStart = second.result.current.start();
    });
    expect(sttModule.stream).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishNatively();
      await secondStart;
    });
    expect(sttModule.stream).toHaveBeenCalledTimes(2);
    expect(second.result.current.status).toBe('listening');
  });
});

describe('the speech model after dictation', () => {
  it('is released once a finished dictation has been read to the end', async () => {
    const { result } = renderHook(() => useSpeechInput());
    await act(async () => {
      readAll((await result.current.start())!);
    });
    await act(async () => {
      await result.current.stop();
    });

    await waitFor(() => expect(sttModule.dispose).toHaveBeenCalledTimes(1));
    expect(useSTTStore.getState().module).toBeNull();
    expect(useSTTStore.getState().isReady).toBe(false);
  });

  it('is released when the dictation is abandoned', async () => {
    const { result } = renderHook(() => useSpeechInput());
    await act(async () => {
      const transcript = (await result.current.start())!;
      const reading = transcript.next();
      result.current.abandon();
      await reading;
      await transcript.return();
    });

    await waitFor(() => expect(sttModule.dispose).toHaveBeenCalledTimes(1));
    expect(useSTTStore.getState().module).toBeNull();
  });

  it('is loaded again for the next dictation', async () => {
    const { result } = renderHook(() => useSpeechInput());
    await act(async () => {
      readAll((await result.current.start())!);
    });
    await act(async () => {
      await result.current.stop();
    });
    await waitFor(() => expect(sttModule.dispose).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.start();
    });

    expect(createWhisperSpeechToText).toHaveBeenCalledTimes(2);
  });
});

describe('speech input whose recorder will not stop', () => {
  it('reports the failed stop and still closes the stream', async () => {
    const recorder = jest.spyOn(audioApi, 'AudioRecorder').mockImplementation(
      () =>
        ({
          onAudioReady: jest.fn(),
          start: jest.fn(),
          stop: jest.fn(() => {
            throw new Error('recorder gone');
          }),
        }) as never
    );
    const { result } = renderHook(() => useSpeechInput());
    await act(async () => {
      readAll((await result.current.start())!);
    });

    let stopped!: boolean;
    await act(async () => {
      stopped = await result.current.stop();
    });

    expect(stopped).toBe(false);
    expect(sttModule.streamStop).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('idle');
    await waitFor(() => expect(useSTTStore.getState().streamEnd).toBeNull());
    recorder.mockRestore();
  });
});

describe('a dictation stopped while its microphone is still starting', () => {
  const recorderStartingSlowly = () => {
    const microphone = {
      started: () => {},
      events: [] as ('started' | 'stopped')[],
    };
    jest.spyOn(audioApi, 'AudioRecorder').mockImplementation(
      () =>
        ({
          onAudioReady: jest.fn(),
          start: jest.fn(
            () =>
              new Promise<void>((resolve) => {
                microphone.started = () => {
                  microphone.events.push('started');
                  resolve();
                };
              })
          ),
          stop: jest.fn(() => microphone.events.push('stopped')),
        }) as never
    );
    return microphone;
  };

  const stopWhileMicrophoneStarts = async () => {
    const microphone = recorderStartingSlowly();
    const { result } = renderHook(() => useSpeechInput());
    let started!: ReturnType<typeof result.current.start>;
    act(() => {
      started = result.current.start();
    });
    await waitFor(() => expect(result.current.status).toBe('listening'));

    await act(async () => {
      await result.current.stop();
    });
    let transcriptEnded = false;
    await act(async () => {
      microphone.started();
      readAll((await started)!).then(() => {
        transcriptEnded = true;
      });
    });
    return { result, microphone, transcriptEnded: () => transcriptEnded };
  };

  afterEach(() => jest.restoreAllMocks());

  it('finishes the transcript instead of staying on "Finishing the transcript" for good', async () => {
    const { result, transcriptEnded } = await stopWhileMicrophoneStarts();

    await waitFor(() => expect(transcriptEnded()).toBe(true));
    expect(result.current.status).toBe('idle');
  });

  it('turns the microphone off once it has started, so a stop that reached it first leaves no recording on', async () => {
    const { microphone } = await stopWhileMicrophoneStarts();

    expect(microphone.events).toEqual(['stopped', 'started', 'stopped']);
  });
});

describe('the audio session dictation turns on', () => {
  const sessionTurnedOff = () =>
    (AudioManager.setAudioSessionActivity as jest.Mock).mock.calls.some(
      ([active]) => active === false
    );

  it('is turned off again when dictation is cancelled while the model loads', async () => {
    let finishLoading!: (module: typeof sttModule) => void;
    (createWhisperSpeechToText as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishLoading = resolve;
        })
    );
    const { result } = renderHook(() => useSpeechInput());

    let started!: Promise<unknown>;
    await act(async () => {
      started = result.current.start();
      await Promise.resolve();
    });
    await act(async () => {
      result.current.stop();
      finishLoading(sttModule);
      await expect(started).resolves.toBeNull();
    });

    expect(sessionTurnedOff()).toBe(true);
  });

  it('stays on for a dictation reopened while a cancelled one waited for the model', async () => {
    let finishLoading!: (module: typeof sttModule) => void;
    (createWhisperSpeechToText as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishLoading = resolve;
        })
    );
    const cancelled = renderHook(() => useSpeechInput());
    const reopened = renderHook(() => useSpeechInput());

    let cancelledStart!: Promise<unknown>;
    let reopenedStart!: Promise<unknown>;
    await act(async () => {
      cancelledStart = cancelled.result.current.start();
      await Promise.resolve();
      cancelled.result.current.stop();
      reopenedStart = reopened.result.current.start();
      await Promise.resolve();
    });
    await act(async () => {
      finishLoading(sttModule);
      await expect(cancelledStart).resolves.toBeNull();
      await reopenedStart;
    });

    expect(reopened.result.current.status).toBe('listening');
    expect(sessionTurnedOff()).toBe(false);
  });

  it('is turned off when the recorder will not stop', async () => {
    const recorder = jest.spyOn(audioApi, 'AudioRecorder').mockImplementation(
      () =>
        ({
          onAudioReady: jest.fn(),
          start: jest.fn(),
          stop: jest.fn(() => {
            throw new Error('recorder gone');
          }),
        }) as never
    );
    const { result } = renderHook(() => useSpeechInput());
    await act(async () => {
      readAll((await result.current.start())!);
    });

    await act(async () => {
      await result.current.stop();
    });

    expect(sessionTurnedOff()).toBe(true);
    recorder.mockRestore();
  });

  it('is turned off and the stream closed when the recorder cannot start', async () => {
    jest.spyOn(audioApi, 'AudioRecorder').mockImplementation(
      () =>
        ({
          onAudioReady: jest.fn(),
          start: jest.fn(() => ({
            status: 'error',
            message: 'microphone busy',
          })),
          stop: jest.fn(),
        }) as never
    );
    const { result } = renderHook(() => useSpeechInput());

    await act(async () => {
      await expect(result.current.start()).rejects.toThrow('microphone busy');
    });

    expect(sessionTurnedOff()).toBe(true);
    expect(sttModule.streamStop).toHaveBeenCalledTimes(1);
    expect(useSTTStore.getState().streamEnd).toBeNull();
    expect(result.current.status).toBe('idle');
  });

  it('is turned off when the speech model fails to load', async () => {
    (createWhisperSpeechToText as jest.Mock).mockRejectedValueOnce(
      new Error('download failed')
    );
    const { result } = renderHook(() => useSpeechInput());

    await act(async () => {
      await expect(result.current.start()).rejects.toThrow();
    });

    expect(sessionTurnedOff()).toBe(true);
  });
});
