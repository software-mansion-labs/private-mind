import type { LiveAudioSource } from './audioSource';

type ChunkListener = (chunk: Float32Array) => void;

let listener: ChunkListener | null = null;

export const listenToLiveAudio = (next: ChunkListener) => {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
};

export const sharingLiveAudio = (source: LiveAudioSource): LiveAudioSource => ({
  ...source,
  start: (onChunk) =>
    source.start((chunk) => {
      listener?.(chunk);
      onChunk(chunk);
    }),
});
