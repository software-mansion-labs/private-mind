export const AudioManager = {
  requestRecordingPermissions: jest.fn(() => Promise.resolve('Granted')),
  setAudioSessionOptions: jest.fn(),
  setAudioSessionActivity: jest.fn(() => Promise.resolve()),
  addSystemEventListener: jest.fn(() => ({ remove: jest.fn() })),
};

export class AudioRecorder {
  static last: AudioRecorder | null = null;
  constructor() {
    AudioRecorder.last = this;
  }
  onAudioReady = jest.fn();
  start = jest.fn(() => Promise.resolve({ status: 'success' }));
  stop = jest.fn(() => Promise.resolve({ status: 'success' }));
}

export class FakeBufferQueueSource {
  onBufferEnded: ((event: unknown) => void) | null = null;
  connect = jest.fn();
  enqueueBuffer = jest.fn(() => 'buffer');
  clearBuffers = jest.fn();
  start = jest.fn();
  stop = jest.fn();
}

export class AudioContext {
  static lastQueue: FakeBufferQueueSource | null = null;
  static lastContext: AudioContext | null = null;
  constructor() {
    AudioContext.lastContext = this;
  }
  destination = {};
  currentTime = 0;
  close = jest.fn(() => Promise.resolve());
  suspend = jest.fn(() => Promise.resolve());
  resume = jest.fn(() => Promise.resolve());
  createBuffer = jest.fn((_channels: number, length: number) => ({
    length,
    copyToChannel: jest.fn(),
  }));
  createBufferQueueSource = jest.fn(() => {
    const queue = new FakeBufferQueueSource();
    AudioContext.lastQueue = queue;
    return queue;
  });
}

export const decodeAudioData = jest.fn();
