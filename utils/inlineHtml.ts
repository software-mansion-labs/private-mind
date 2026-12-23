const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  'n': 'ⁿ',
  'i': 'ⁱ',
};

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  'a': 'ₐ',
  'e': 'ₑ',
  'h': 'ₕ',
  'i': 'ᵢ',
  'j': 'ⱼ',
  'k': 'ₖ',
  'l': 'ₗ',
  'm': 'ₘ',
  'n': 'ₙ',
  'o': 'ₒ',
  'p': 'ₚ',
  'r': 'ᵣ',
  's': 'ₛ',
  't': 'ₜ',
  'u': 'ᵤ',
  'v': 'ᵥ',
  'x': 'ₓ',
};

const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/;
const SUPERSCRIPT_TAG = /<sup>([^<]*)<\/sup>/gi;
const SUBSCRIPT_TAG = /<sub>([^<]*)<\/sub>/gi;
const LINE_BREAK_TAG = /<br\s*\/?>/gi;
const UNFINISHED_TAG = /<(?:\/(?:su?[pb]?)?|su[pb]?|br?\s*\/?)$/i;
const LEFTOVER_TAG = /<\/?(?:sup|sub)>/gi;

const inScript = (
  content: string,
  script: Record<string, string>,
  fallbackMark: string
) => {
  const characters = [...content.trim()];
  if (characters.length === 0) return '';
  return characters.every((character) => character in script)
    ? characters.map((character) => script[character]).join('')
    : `${fallbackMark}(${content.trim()})`;
};

const isTableRow = (line: string) => line.trimStart().startsWith('|');

const withoutLineBreakTags = (prose: string) =>
  prose
    .split('\n')
    .map((line) => line.replace(LINE_BREAK_TAG, isTableRow(line) ? ' ' : '\n'))
    .join('\n');

const tidyProse = (prose: string) =>
  withoutLineBreakTags(prose)
    .replace(SUPERSCRIPT_TAG, (_, content: string) =>
      inScript(content, SUPERSCRIPTS, '^')
    )
    .replace(SUBSCRIPT_TAG, (_, content: string) =>
      inScript(content, SUBSCRIPTS, '_')
    )
    .replace(LEFTOVER_TAG, '');

export const withoutInlineHtml = (markdown: string): string => {
  if (!markdown.includes('<')) return markdown;
  const parts = markdown.split(CODE);
  const lastIndex = parts.length - 1;
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part;
      const tidied = tidyProse(part);
      return index === lastIndex ? tidied.replace(UNFINISHED_TAG, '') : tidied;
    })
    .join('');
};
