export const ASK_LINK_PARAM = 'ask';

const MAX_ASKED_CHARS = 2000;

export const questionFromLink = (
  raw: string | string[] | undefined
): string | undefined => {
  const first = Array.isArray(raw) ? raw[0] : raw;
  const question = first?.trim().slice(0, MAX_ASKED_CHARS).trim();
  return question || undefined;
};
