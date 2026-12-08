export const stringArgument = (
  args: Record<string, unknown>,
  key: string
): string | null => {
  const value = args[key];
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
};

export const ASK_THE_USER =
  'Ask the user for it in one short question, without explaining formats.';

export const missingArgument = (tool: string, key: string): string =>
  `Error: ${tool} needs "${key}". ${ASK_THE_USER}`;

export const clippedText = (text: string, limit: number): string =>
  text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
