const TEMPLATE_PLACEHOLDER =
  /^(?:HH:MM|YYYY-MM-DD(?:[ T]HH:MM)?|TBD|TODO|N\/A|\.{3}|…|someone|somebody|unknown|recipient)$|\bto be provided\b|\bplaceholder\b/i;

export const stringArgument = (
  args: Record<string, unknown>,
  key: string
): string | null => {
  const value = args[key];
  if (typeof value === 'string' && value.trim()) {
    const text = value.trim();
    return TEMPLATE_PLACEHOLDER.test(text) ? null : text;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
};

export const ASK_THE_USER =
  'Ask the user for it in one short question, without explaining formats.';

export const missingArgument = (tool: string, key: string): string =>
  `Error: ${tool} needs "${key}". ${ASK_THE_USER}`;

export const clippedText = (text: string, limit: number): string =>
  text.length > limit ? `${text.slice(0, limit - 1)}…` : text;

export const previewText = (text: string, limit: number): string =>
  text.length > limit
    ? `${text.slice(0, limit - 1)}… (+${text.length - limit + 1} more characters)`
    : text;
