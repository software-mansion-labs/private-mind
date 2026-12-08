type SplashState = typeof import('../utils/splashState');

let splash: SplashState;

const settled = async (promise: Promise<void>) => {
  let done = false;
  promise.then(() => {
    done = true;
  });
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
  return done;
};

beforeEach(() => {
  jest.resetModules();
  splash = require('../utils/splashState');
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('waiting for the first screen', () => {
  it('stays pending while the splash is still showing', async () => {
    expect(await settled(splash.firstScreenDrawn())).toBe(false);
  });

  it('resolves on the frame after the splash finishes', async () => {
    const frames: Array<() => void> = [];
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(() => callback(0));
        return frames.length;
      });
    const drawn = splash.firstScreenDrawn();

    splash.markSplashFinished();
    expect(await settled(drawn)).toBe(false);
    expect(frames).toHaveLength(1);

    frames[0]();
    expect(await settled(drawn)).toBe(true);
  });

  it('resolves for callers that ask after the splash has finished', async () => {
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        callback(0);
        return 1;
      });
    splash.markSplashFinished();

    expect(await settled(splash.firstScreenDrawn())).toBe(true);
  });
});
