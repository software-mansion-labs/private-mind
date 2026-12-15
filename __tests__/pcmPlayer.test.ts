import { AudioContext } from 'react-native-audio-api';
import { createPcmPlayer } from '../utils/read-aloud/pcmPlayer';

const lastQueue = () =>
  (AudioContext as unknown as { lastQueue: any }).lastQueue;

const lastContext = () =>
  (AudioContext as unknown as { lastContext: any }).lastContext;

const chunk = () => new Float32Array([0.1, 0.2, 0.3]);

describe('createPcmPlayer', () => {
  it('starts the queue with the first chunk only', () => {
    const player = createPcmPlayer(24000);
    player.enqueue(chunk());
    player.enqueue(chunk());
    expect(lastQueue().enqueueBuffer).toHaveBeenCalledTimes(2);
    expect(lastQueue().start).toHaveBeenCalledTimes(1);
    expect(lastQueue().start).toHaveBeenCalledWith(0, 0);
  });

  it('hands the chunk to the audio buffer without copying it first', () => {
    const player = createPcmPlayer(24000);
    const samples = chunk();
    player.enqueue(samples);
    const buffer = lastContext().createBuffer.mock.results[0].value;
    expect(buffer.copyToChannel).toHaveBeenCalledTimes(1);
    expect(buffer.copyToChannel.mock.calls[0][0]).toBe(samples);
  });

  it('finishes only once every queued buffer has ended', async () => {
    const player = createPcmPlayer(24000);
    player.enqueue(chunk());
    player.enqueue(chunk());
    let finished = false;
    const done = player.finish().then(() => {
      finished = true;
    });

    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    await Promise.resolve();
    expect(finished).toBe(false);

    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    await done;
    expect(finished).toBe(true);
  });

  it('does not treat a starved queue as the end while more may come', async () => {
    const player = createPcmPlayer(24000);
    player.enqueue(chunk());
    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    player.enqueue(chunk());
    let finished = false;
    const done = player.finish().then(() => {
      finished = true;
    });
    await Promise.resolve();
    expect(finished).toBe(false);
    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    await done;
  });

  it('finishes at once when nothing was queued', async () => {
    const player = createPcmPlayer(24000);
    await expect(player.finish()).resolves.toBeUndefined();
  });

  it('stop releases a pending finish, silences the queue and closes the context', async () => {
    const player = createPcmPlayer(24000);
    player.enqueue(chunk());
    const done = player.finish();
    await player.stop();
    await done;
    expect(lastQueue().clearBuffers).toHaveBeenCalled();
    expect(lastQueue().stop).toHaveBeenCalled();
  });

  it('ignores chunks queued after stop', async () => {
    const player = createPcmPlayer(24000);
    await player.stop();
    player.enqueue(chunk());
    expect(lastQueue().enqueueBuffer).not.toHaveBeenCalled();
  });

  it('can be stopped twice', async () => {
    const player = createPcmPlayer(24000);
    await player.stop();
    await expect(player.stop()).resolves.toBeUndefined();
  });

  it('keeps a second stop waiting for the context that is still closing', async () => {
    const player = createPcmPlayer(24000);
    let closed!: () => void;
    lastContext().close.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          closed = resolve;
        })
    );
    const first = player.stop();
    const second = player.stop();
    let secondDone = false;
    second.then(() => {
      secondDone = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(secondDone).toBe(false);
    expect(lastContext().close).toHaveBeenCalledTimes(1);
    closed();
    await Promise.all([first, second]);
    expect(secondDone).toBe(true);
  });

  describe('starving', () => {
    const listeners = () => ({ onStarved: jest.fn(), onFed: jest.fn() });

    it('reports starvation when every enqueued buffer has ended before finish', () => {
      const hooks = listeners();
      const player = createPcmPlayer(24000, hooks);
      player.enqueue(chunk());
      player.enqueue(chunk());
      lastQueue().onBufferEnded({ isLastBufferInQueue: false });
      expect(hooks.onStarved).not.toHaveBeenCalled();
      lastQueue().onBufferEnded({ isLastBufferInQueue: true });
      expect(hooks.onStarved).toHaveBeenCalledTimes(1);
    });

    it('reports being fed once when a chunk arrives after starving', () => {
      const hooks = listeners();
      const player = createPcmPlayer(24000, hooks);
      player.enqueue(chunk());
      expect(hooks.onFed).not.toHaveBeenCalled();
      lastQueue().onBufferEnded({ isLastBufferInQueue: true });
      player.enqueue(chunk());
      player.enqueue(chunk());
      expect(hooks.onFed).toHaveBeenCalledTimes(1);
    });

    it('does not report starvation once finish has sealed the queue', async () => {
      const hooks = listeners();
      const player = createPcmPlayer(24000, hooks);
      player.enqueue(chunk());
      const done = player.finish();
      lastQueue().onBufferEnded({ isLastBufferInQueue: true });
      await done;
      expect(hooks.onStarved).not.toHaveBeenCalled();
    });
  });

  describe('pausing', () => {
    const lastContext = () =>
      (AudioContext as unknown as { lastContext: any }).lastContext;

    it('suspends the audio context on pause and resumes it on resume', async () => {
      const player = createPcmPlayer(24000);
      player.enqueue(chunk());

      await player.pause();
      expect(lastContext().suspend).toHaveBeenCalledTimes(1);

      await player.resume();
      expect(lastContext().resume).toHaveBeenCalledTimes(1);
    });

    it('does not suspend twice or resume what is not paused', async () => {
      const player = createPcmPlayer(24000);
      await player.resume();
      await player.pause();
      await player.pause();
      expect(lastContext().resume).not.toHaveBeenCalled();
      expect(lastContext().suspend).toHaveBeenCalledTimes(1);
    });

    it('keeps accepting chunks while paused', async () => {
      const player = createPcmPlayer(24000);
      player.enqueue(chunk());
      await player.pause();
      player.enqueue(chunk());
      expect(lastQueue().enqueueBuffer).toHaveBeenCalledTimes(2);
    });

    it('does not finish while paused even when every buffer has ended', async () => {
      const player = createPcmPlayer(24000);
      player.enqueue(chunk());
      await player.pause();
      lastQueue().onBufferEnded({ isLastBufferInQueue: true });
      let finished = false;
      const done = player.finish().then(() => {
        finished = true;
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(finished).toBe(false);

      await player.resume();
      await done;
      expect(finished).toBe(true);
    });

    it('stops from paused, releasing a pending finish and closing the context', async () => {
      const player = createPcmPlayer(24000);
      player.enqueue(chunk());
      await player.pause();
      const done = player.finish();

      await player.stop();
      await done;

      expect(lastQueue().clearBuffers).toHaveBeenCalled();
      expect(lastContext().close).toHaveBeenCalled();
    });

    it('cannot be resumed after stop', async () => {
      const player = createPcmPlayer(24000);
      await player.pause();
      await player.stop();
      await player.resume();
      expect(lastContext().resume).not.toHaveBeenCalled();
    });
  });
});

describe('elapsedSeconds', () => {
  it('is zero before anything plays and follows the audio clock after', () => {
    const player = createPcmPlayer(24000);
    expect(player.elapsedSeconds()).toBe(0);
    player.enqueue(new Float32Array([0.1]));
    (
      AudioContext as unknown as { lastContext: { currentTime: number } }
    ).lastContext.currentTime = 1.5;
    expect(player.elapsedSeconds()).toBe(1.5);
  });

  it('does not count the time the queue sat empty', () => {
    const player = createPcmPlayer(24000);
    const clock = lastContext();
    clock.currentTime = 0;
    player.enqueue(chunk());
    clock.currentTime = 5;
    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    clock.currentTime = 8;
    expect(player.elapsedSeconds()).toBe(5);
    player.enqueue(chunk());
    clock.currentTime = 9;
    expect(player.elapsedSeconds()).toBe(6);
  });

  it('subtracts every gap, not only the first', () => {
    const player = createPcmPlayer(24000);
    const clock = lastContext();
    clock.currentTime = 0;
    player.enqueue(chunk());
    clock.currentTime = 2;
    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    clock.currentTime = 4;
    player.enqueue(chunk());
    clock.currentTime = 6;
    lastQueue().onBufferEnded({ isLastBufferInQueue: true });
    clock.currentTime = 7;
    player.enqueue(chunk());
    clock.currentTime = 8;
    expect(player.elapsedSeconds()).toBe(5);
  });
});
