import { useToolConfirmationStore } from '../store/toolConfirmationStore';

const REQUEST = {
  title: 'Set a timer',
  detail: '10 min',
  confirmLabel: 'Set timer',
};

beforeEach(() => useToolConfirmationStore.setState({ pending: null }));

describe('toolConfirmationStore', () => {
  it('shows the request on the message until the user answers', async () => {
    const answer = useToolConfirmationStore.getState().ask(7, REQUEST);
    expect(useToolConfirmationStore.getState().pending).toEqual({
      ...REQUEST,
      messageLocalId: 7,
    });
    useToolConfirmationStore.getState().respond(true);
    await expect(answer).resolves.toBe(true);
    expect(useToolConfirmationStore.getState().pending).toBeNull();
  });

  it('reports a cancel as not confirmed', async () => {
    const answer = useToolConfirmationStore.getState().ask(7, REQUEST);
    useToolConfirmationStore.getState().respond(false);
    await expect(answer).resolves.toBe(false);
  });

  it('cancels when the turn is stopped while the card waits', async () => {
    const controller = new AbortController();
    const answer = useToolConfirmationStore
      .getState()
      .ask(7, REQUEST, controller.signal);
    controller.abort();
    await expect(answer).resolves.toBe(false);
    expect(useToolConfirmationStore.getState().pending).toBeNull();
  });

  it('never asks for a turn that was already stopped', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      useToolConfirmationStore.getState().ask(7, REQUEST, controller.signal)
    ).resolves.toBe(false);
    expect(useToolConfirmationStore.getState().pending).toBeNull();
  });

  it('cancels an older request when a new one replaces it', async () => {
    const first = useToolConfirmationStore.getState().ask(7, REQUEST);
    const second = useToolConfirmationStore.getState().ask(8, REQUEST);
    await expect(first).resolves.toBe(false);
    useToolConfirmationStore.getState().respond(true);
    await expect(second).resolves.toBe(true);
  });

  it('ignores a tap when nothing is pending', () => {
    expect(() =>
      useToolConfirmationStore.getState().respond(true)
    ).not.toThrow();
  });
});
