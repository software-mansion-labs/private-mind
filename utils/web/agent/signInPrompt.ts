export type SignInPrompter = (
  url: string,
  signal?: AbortSignal
) => Promise<boolean>;

let prompter: SignInPrompter | null = null;

export const setSignInPrompter = (next: SignInPrompter | null): void => {
  prompter = next;
};

export const askToSignIn: SignInPrompter = (url, signal) =>
  prompter ? prompter(url, signal) : Promise.resolve(false);

let closeWaiters: (() => void)[] = [];

export const waitForBrowserClose = (signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      signal?.removeEventListener('abort', done);
      closeWaiters = closeWaiters.filter((waiter) => waiter !== done);
      resolve();
    };
    signal?.addEventListener('abort', done, { once: true });
    closeWaiters.push(done);
  });

export const notifyBrowserClosed = (): void => {
  const waiters = closeWaiters;
  closeWaiters = [];
  waiters.forEach((done) => done());
};

let browserOpener: ((url: string) => void) | null = null;

export const setSignInBrowserOpener = (
  next: ((url: string) => void) | null
): void => {
  browserOpener = next;
};

export const openSignInBrowser = (url: string): boolean => {
  if (!browserOpener) return false;
  browserOpener(url);
  return true;
};
