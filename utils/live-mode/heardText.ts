const NON_SPEECH_MARKER = /\[[^\]]*\]|\([^)]*\)|<\|[^|]*\|>/g;
const SILENCE_PHRASES = new Set([
  'you',
  'thanks for watching',
  'thank you for watching',
]);

const comparable = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

export const heardText = (transcript: string): string => {
  const spoken = transcript
    .replace(NON_SPEECH_MARKER, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(spoken)) return '';
  if (SILENCE_PHRASES.has(comparable(spoken))) return '';
  return spoken;
};
