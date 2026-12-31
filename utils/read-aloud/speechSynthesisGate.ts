let release: (() => void) | null = null;
let held: Promise<void> | null = null;

export const holdSpeechSynthesisGate = () => {
  if (release) return;
  held = new Promise<void>((resolve) => {
    release = resolve;
  });
};

export const releaseSpeechSynthesisGate = () => {
  release?.();
  release = null;
  held = null;
};

export const ongoingSpeechSynthesis = (): Promise<void> | null => held;
