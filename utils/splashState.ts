import { useSyncExternalStore } from 'react';

let finished = false;
const listeners = new Set<() => void>();

export const markSplashFinished = (): void => {
  finished = true;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useSplashFinished = (): boolean =>
  useSyncExternalStore(subscribe, () => finished);

const splashFinished = (): Promise<void> =>
  new Promise((resolve) => {
    if (finished) {
      resolve();
      return;
    }
    const unsubscribe = subscribe(() => {
      unsubscribe();
      resolve();
    });
  });

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

export const firstScreenDrawn = async (): Promise<void> => {
  await splashFinished();
  await nextFrame();
};

export const firstScreenAlreadyDrawn = (): Promise<void> =>
  finished ? Promise.resolve() : firstScreenDrawn();
