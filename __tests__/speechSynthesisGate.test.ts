import {
  holdSpeechSynthesisGate,
  ongoingSpeechSynthesis,
  releaseSpeechSynthesisGate,
} from '../utils/read-aloud/speechSynthesisGate';

describe('speech synthesis gate', () => {
  afterEach(releaseSpeechSynthesisGate);

  it('lets work start at once while nothing is being spoken', () => {
    expect(ongoingSpeechSynthesis()).toBeNull();
  });

  it('holds work until live speech has been synthesized', async () => {
    holdSpeechSynthesisGate();
    const speech = ongoingSpeechSynthesis();
    let resumed = false;
    speech?.then(() => {
      resumed = true;
    });
    await Promise.resolve();
    expect(resumed).toBe(false);

    releaseSpeechSynthesisGate();
    await speech;
    expect(resumed).toBe(true);
    expect(ongoingSpeechSynthesis()).toBeNull();
  });
});
