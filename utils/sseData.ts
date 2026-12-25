export interface SseDataReader {
  push: (text: string) => string[];
}

const DATA_FIELD = 'data:';

export const createSseDataReader = (): SseDataReader => {
  let pending = '';
  return {
    push: (text) => {
      pending += text;
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      return lines
        .map((line) => line.trim())
        .filter((line) => line.startsWith(DATA_FIELD))
        .map((line) => line.slice(DATA_FIELD.length).trim());
    },
  };
};
