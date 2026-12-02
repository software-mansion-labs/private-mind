import { AudioManager, AudioRecorder } from 'react-native-audio-api';
import { useSTTStore } from '../store/sttStore';
import { createVoiceRecording } from '../utils/read-aloud/custom-voice/voiceRecording';
import { VOICE_RECORDING_TOO_LITTLE_SPEECH_MESSAGE } from '../constants/copy/custom-voice';

jest.mock('../store/sttStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useSTTStore: create(
      (
        set: (state: object) => void,
        get: () => { audioSessionOwner: number }
      ) => ({
        audioSessionOwner: 0,
        claimAudioSession: () => {
          const claim = get().audioSessionOwner + 1;
          set({ audioSessionOwner: claim });
          return claim;
        },
      })
    ),
  };
});

type AudioReady = (event: {
  buffer: { sampleRate: number; getChannelData: () => Float32Array };
}) => void;

const lastRecorder = () =>
  (AudioRecorder as unknown as { last: Record<string, jest.Mock> }).last;

const SPEECH = 0.1;
const PAUSE_SECONDS = 0.5;
const PADDING_SECONDS = 0.15;

const feed = (seconds: number, rate = 24_000, level = SPEECH) => {
  const recorder = lastRecorder();
  const handler = recorder.onAudioReady.mock.calls[0]![1] as AudioReady;
  handler({
    buffer: {
      sampleRate: rate,
      getChannelData: () =>
        new Float32Array(Math.round(seconds * rate)).fill(level),
    },
  });
};

const feedPause = (rate = 24_000) => feed(PAUSE_SECONDS, rate, 0);

const feedReading = (seconds: number, rate = 24_000) => {
  feedPause(rate);
  feed(seconds, rate);
  feedPause(rate);
};

beforeEach(() => {
  jest.clearAllMocks();
  (AudioManager.requestRecordingPermissions as jest.Mock).mockResolvedValue(
    'Granted'
  );
});

describe('createVoiceRecording', () => {
  it('records at 24 kHz and hands back the prepared clip', async () => {
    const seconds = jest.fn();
    const recording = createVoiceRecording({
      onSeconds: seconds,
      onLimit: jest.fn(),
    });
    await recording.start();
    const recorder = lastRecorder();
    expect(recorder.onAudioReady.mock.calls[0]![0]).toEqual(
      expect.objectContaining({ sampleRate: 24_000, channelCount: 1 })
    );

    feedPause();
    feed(2);
    feed(3);
    feedPause();
    const clip = await recording.stop();
    expect(clip).toHaveLength(Math.round((5 + 2 * PADDING_SECONDS) * 24_000));
    expect(seconds).toHaveBeenLastCalledWith(5 + 2 * PAUSE_SECONDS);
    expect(recorder.stop).toHaveBeenCalled();
  });

  it('converts a recording the device made at another sample rate', async () => {
    const recording = createVoiceRecording({
      onSeconds: jest.fn(),
      onLimit: jest.fn(),
    });
    await recording.start();
    feedReading(2, 48_000);
    expect(await recording.stop()).toHaveLength(
      Math.round((2 + 2 * PADDING_SECONDS) * 24_000)
    );
  });

  it('refuses a recording shorter than one second', async () => {
    const recording = createVoiceRecording({
      onSeconds: jest.fn(),
      onLimit: jest.fn(),
    });
    await recording.start();
    feedReading(0.5);
    await expect(recording.stop()).rejects.toThrow(
      VOICE_RECORDING_TOO_LITTLE_SPEECH_MESSAGE
    );
  });

  it('asks to stop once, when twenty seconds are reached', async () => {
    const onLimit = jest.fn();
    const recording = createVoiceRecording({ onSeconds: jest.fn(), onLimit });
    await recording.start();
    feedPause();
    feed(18);
    expect(onLimit).not.toHaveBeenCalled();
    feed(2, 24_000, 0);
    feed(1, 24_000, 0);
    expect(onLimit).toHaveBeenCalledTimes(1);
    expect(await recording.stop()).toHaveLength(
      Math.round((18 + 2 * PADDING_SECONDS) * 24_000)
    );
  });

  it('keeps no audio that arrives after the limit was reached', async () => {
    const seconds = jest.fn();
    const recording = createVoiceRecording({
      onSeconds: seconds,
      onLimit: jest.fn(),
    });
    await recording.start();
    feedPause();
    feed(18);
    feed(2, 24_000, 0);
    const callsAtLimit = seconds.mock.calls.length;
    feed(5);
    expect(seconds).toHaveBeenCalledTimes(callsAtLimit);
    expect(await recording.stop()).toHaveLength(
      Math.round((18 + 2 * PADDING_SECONDS) * 24_000)
    );
  });

  it('does not record without microphone permission', async () => {
    (AudioManager.requestRecordingPermissions as jest.Mock).mockResolvedValue(
      'Denied'
    );
    const recording = createVoiceRecording({
      onSeconds: jest.fn(),
      onLimit: jest.fn(),
    });
    await expect(recording.start()).rejects.toThrow('microphone');
    const recorder = lastRecorder();
    expect(recorder.start).not.toHaveBeenCalled();
  });

  it('takes the audio session for the recording and gives it back', async () => {
    const recording = createVoiceRecording({
      onSeconds: jest.fn(),
      onLimit: jest.fn(),
    });
    const before = useSTTStore.getState().audioSessionOwner;
    await recording.start();
    expect(useSTTStore.getState().audioSessionOwner).toBe(before + 1);
    expect(AudioManager.setAudioSessionOptions).toHaveBeenCalledWith(
      expect.objectContaining({ iosCategory: 'playAndRecord' })
    );
    feedReading(2);
    await recording.stop();
    expect(AudioManager.setAudioSessionActivity).toHaveBeenLastCalledWith(
      false
    );
  });

  it('drops what was recorded when aborted', async () => {
    const recording = createVoiceRecording({
      onSeconds: jest.fn(),
      onLimit: jest.fn(),
    });
    await recording.start();
    feed(2);
    await recording.abort();
    const recorder = lastRecorder();
    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });

  describe('when halted before start has resolved', () => {
    const deferred = () => {
      let resolve: () => void = () => {};
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      return { promise, resolve };
    };

    const startWithSlowSession = () => {
      const session = deferred();
      (AudioManager.setAudioSessionActivity as jest.Mock).mockReturnValueOnce(
        session.promise
      );
      const recording = createVoiceRecording({
        onSeconds: jest.fn(),
        onLimit: jest.fn(),
      });
      const started = recording.start();
      return { recording, session, started };
    };

    it('never turns the microphone on after a stop', async () => {
      const { recording, session, started } = startWithSlowSession();
      await Promise.resolve();
      await expect(recording.stop()).rejects.toThrow();
      session.resolve();
      await started;
      const recorder = lastRecorder();
      expect(recorder.onAudioReady).not.toHaveBeenCalled();
      expect(recorder.start).not.toHaveBeenCalled();
      expect(AudioManager.setAudioSessionActivity).toHaveBeenLastCalledWith(
        false
      );
    });

    it('never turns the microphone on after an abort', async () => {
      const { recording, session, started } = startWithSlowSession();
      await Promise.resolve();
      await recording.abort();
      session.resolve();
      await started;
      const recorder = lastRecorder();
      expect(recorder.onAudioReady).not.toHaveBeenCalled();
      expect(recorder.start).not.toHaveBeenCalled();
      expect(AudioManager.setAudioSessionActivity).toHaveBeenLastCalledWith(
        false
      );
    });

    it('stops a recorder that came alive after the abort', async () => {
      const startGate = deferred();
      const onSeconds = jest.fn();
      const recording = createVoiceRecording({ onSeconds, onLimit: jest.fn() });
      const recorder = lastRecorder();
      recorder.start.mockReturnValueOnce(
        startGate.promise.then(() => ({ status: 'success' }))
      );
      const started = recording.start();
      await new Promise((resolve) => setImmediate(resolve));
      await recording.abort();
      recorder.stop.mockClear();
      startGate.resolve();
      await started;
      expect(recorder.stop).toHaveBeenCalledTimes(1);
      feed(2);
      expect(onSeconds).not.toHaveBeenCalled();
    });

    it('does not ask for the microphone when halted before permission arrives', async () => {
      const recording = createVoiceRecording({
        onSeconds: jest.fn(),
        onLimit: jest.fn(),
      });
      const started = recording.start();
      await recording.abort();
      await started;
      expect(lastRecorder().onAudioReady).not.toHaveBeenCalled();
      expect(AudioManager.setAudioSessionOptions).not.toHaveBeenCalled();
    });
  });
});
