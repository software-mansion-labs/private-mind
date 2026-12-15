import { AudioContext } from 'react-native-audio-api';

export interface PcmPlayer {
  enqueue: (samples: Float32Array<ArrayBuffer>) => void;
  finish: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  elapsedSeconds: () => number;
}

export interface PcmPlayerListeners {
  onStarved?: () => void;
  onFed?: () => void;
}

const START_NOW = 0;
const FROM_FIRST_SAMPLE = 0;

export const createPcmPlayer = (
  sampleRate: number,
  { onStarved, onFed }: PcmPlayerListeners = {}
): PcmPlayer => {
  const context = new AudioContext({ sampleRate });
  const queue = context.createBufferQueueSource();
  queue.connect(context.destination);

  let enqueued = 0;
  let ended = 0;
  let sealed = false;
  let stopped = false;
  let started = false;
  let paused = false;
  let starved = false;
  let starvedAt = 0;
  let starvedSeconds = 0;

  let settle!: () => void;
  const settled = new Promise<void>((resolve) => {
    settle = resolve;
  });

  const settleWhenDrained = () => {
    if (stopped || (sealed && !paused && ended >= enqueued)) settle();
  };

  queue.onBufferEnded = () => {
    ended += 1;
    settleWhenDrained();
    if (stopped || sealed || starved || ended < enqueued) return;
    starved = true;
    starvedAt = context.currentTime;
    onStarved?.();
  };

  const enqueue = (samples: Float32Array<ArrayBuffer>) => {
    if (stopped || sealed || samples.length === 0) return;
    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    queue.enqueueBuffer(buffer);
    enqueued += 1;
    if (starved) {
      starved = false;
      starvedSeconds += context.currentTime - starvedAt;
      onFed?.();
    }
    if (started) return;
    started = true;
    queue.start(START_NOW, FROM_FIRST_SAMPLE);
  };

  const finish = () => {
    sealed = true;
    settleWhenDrained();
    return settled;
  };

  const pause = async () => {
    if (stopped || paused) return;
    paused = true;
    try {
      await context.suspend();
    } catch (error) {
      console.warn('Could not pause the read-aloud playback', error);
    }
  };

  const resume = async () => {
    if (stopped || !paused) return;
    paused = false;
    try {
      await context.resume();
    } catch (error) {
      console.warn('Could not resume the read-aloud playback', error);
    }
    settleWhenDrained();
  };

  let stopping: Promise<void> | null = null;

  const stopOnce = async () => {
    stopped = true;
    settle();
    try {
      queue.onBufferEnded = null;
      queue.clearBuffers();
      if (started) queue.stop();
    } catch (error) {
      console.warn('Could not stop the read-aloud playback', error);
    }
    try {
      await context.close();
    } catch (error) {
      console.warn('Could not close the read-aloud audio context', error);
    }
  };

  const stop = () => {
    stopping ??= stopOnce();
    return stopping;
  };

  const elapsedSeconds = () => {
    if (!started) return 0;
    const clock = starved ? starvedAt : context.currentTime;
    return Math.max(0, clock - starvedSeconds);
  };

  return { enqueue, finish, pause, resume, stop, elapsedSeconds };
};
