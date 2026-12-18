export const LIVE_SAMPLE_RATE_HZ = 16000;
export const PRE_ROLL_SAMPLES = LIVE_SAMPLE_RATE_HZ / 2;
export const MAX_UTTERANCE_SAMPLES = LIVE_SAMPLE_RATE_HZ * 28;

export type SpeechEvent = 'speechStart' | 'speechEnd' | undefined;

export interface UtteranceBuffer {
  push: (chunk: Float32Array, event: SpeechEvent) => Float32Array | null;
  reset: () => void;
  isHearing: () => boolean;
}

const joined = (chunks: Float32Array[], length: number): Float32Array => {
  const samples = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }
  return samples;
};

export const createUtteranceBuffer = (): UtteranceBuffer => {
  let chunks: Float32Array[] = [];
  let length = 0;
  let hearing = false;

  const reset = () => {
    chunks = [];
    length = 0;
    hearing = false;
  };

  const dropOldPreRoll = () => {
    while (chunks.length > 1 && length - chunks[0].length >= PRE_ROLL_SAMPLES) {
      length -= chunks[0].length;
      chunks.shift();
    }
  };

  const finish = () => {
    const utterance = joined(chunks, length);
    reset();
    return utterance;
  };

  return {
    reset,
    isHearing: () => hearing,
    push: (chunk, event) => {
      chunks.push(chunk.slice());
      length += chunk.length;
      if (event === 'speechStart') hearing = true;
      if (!hearing) {
        dropOldPreRoll();
        return null;
      }
      if (event === 'speechEnd' || length >= MAX_UTTERANCE_SAMPLES) {
        return finish();
      }
      return null;
    },
  };
};
