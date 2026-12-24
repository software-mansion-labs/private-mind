import {
  MAX_SPOKEN_CHARACTERS,
  PRE_CLEAN_MAX_CHARACTERS,
  SENTENCE_LOOKAHEAD_CHARACTERS,
} from '../../constants/read-aloud';
import { SOURCE_BLOCK_LABEL } from '../attributeSources';
import { stripCitations } from '../citations';
import { stripSpecialTokens } from '../specialTokens';
import { sentenceEnds } from './sentences';
import { stripThinkBlocks } from '../thinking';

const FENCED_CODE_BLOCK =
  /(^|\n)[ \t]*(```|~~~)[\s\S]*?(?:\n[ \t]*\2[^\n]*|$)/g;
const TABLE_ROW = /^[ \t]*\|.*$/gm;
const TABLE_RULE =
  /^[ \t]*:?-{2,}:?(?:[ \t]*\|[ \t]*:?-{2,}:?)+[ \t]*\|?[ \t]*$/gm;
const HTML_TAG_NAMES = [
  'a',
  'abbr',
  'b',
  'blockquote',
  'br',
  'center',
  'cite',
  'code',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'font',
  'h[1-6]',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  'q',
  's',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
];
const HTML_TAG = new RegExp(
  `</?(?:${HTML_TAG_NAMES.join('|')})(?=[\\s/>])[^>\\n]*>|<!--[\\s\\S]*?-->`,
  'gi'
);
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const INLINE_LINK = /\[([^\]]+)\]\([^)]*\)/g;
const REFERENCE_LINK = /\[([^\]]+)\]\[[^\]]*\]/g;
const LINK_TARGET =
  '(?:<[^>\\n]+>|(?:https?:\\/\\/|www\\.)\\S+|\\.{0,2}\\/\\S*|[^\\s/]+(?:\\/[^\\s/]+)*\\.[A-Za-z0-9]{1,5}(?:[#?]\\S*)?(?=\\s|$))';
const LINK_DEFINITION = new RegExp(
  `^[ \\t]*\\[[^\\]]+\\]:[ \\t]*${LINK_TARGET}.*$`,
  'gm'
);
const BARE_URL = /(?:https?:\/\/|www\.)[^\s<>)\]]+/gi;
const BARE_EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const SOURCE_REFERENCE = new RegExp(
  `[ \\t]?[(\\[]\\s*${SOURCE_BLOCK_LABEL.source}\\s*[)\\]]`,
  'giu'
);
const FOOTNOTE_REFERENCE = /[ \t]?\[\^[^\]\s]+\]/g;
const FOOTNOTE_DEFINITION = /^[ \t]*\[\^[^\]\s]+\]:.*$/gm;
const SOURCE_MARKER = /[ \t]?【[^】\n]*】/g;
const DISPLAY_MATH = /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g;
const PAREN_MATH = /\\\(([\s\S]*?)\\\)/g;
const DOLLAR_MATH = /(?<![\\$\w])\$(?=\S)([^$\n]*?\S)\$(?![\w$])/g;
const MATH_SIGNAL = /[\\^_={}]/;
const LATEX_COMMAND = /\\[a-zA-Z]+/g;
const BARE_LATEX =
  /\\(?:d?frac|sqrt|sum|prod|int|lim|times|cdot|leq|geq|neq|approx|pi|alpha|beta|gamma|delta|theta|lambda|mu|sigma|omega|infty|text|mathrm|mathbf)(?![a-zA-Z])((?:\{[^{}\n]*\}|\[[^\]\n]*\])*)/g;
const BRACES = /[{}]/g;
const SHIELD_OPEN = '\uE000';
const SHIELD_CLOSE = '\uE001';
const SHIELDED = new RegExp(`${SHIELD_OPEN}(\\d+)${SHIELD_CLOSE}`, 'g');
const HEADING_MARKER = /^[ \t]{0,3}#{1,6}[ \t]+/gm;
const BLOCKQUOTE_MARKER = /^[ \t]*(?:>[ \t]?)+/gm;
const LIST_MARKER = /^[ \t]*(?:[-*+]|\d{1,3}[.)])[ \t]+/gm;
const TASK_BOX = /^\[[ xX]\][ \t]+/gm;
const HORIZONTAL_RULE = /^[ \t]*(?:[-*_][ \t]*){3,}$/gm;
const EMPHASIS = /(^|[^\w])(\*{1,3}|_{1,3}|~~)(?=\S)([^\n]*?\S)\2(?!\w)/g;
const STRONG_EMPHASIS =
  /(^|[^\w*])(\*{2,3}|~~)(?=[^\s*~])([^\n*~]*?[^\s*~])\2/g;
const STRAY_EMPHASIS = /\*{2,3}|~~/g;
const INLINE_CODE = /`([^`\n]*)`/g;
const STRAY_BACKTICKS = /`+/g;
const ESCAPED_PUNCTUATION = /\\([\\`*_{}[\]()#+\-.!|>~])/g;
const EMOJI =
  /[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{25A0}-\u{27BF}\u{2B00}-\u{2BFF}\u{E0020}-\u{E007F}]|\u{FE0E}|\u{FE0F}|\u{200D}|\u{20E3}/gu;
const LINE_ENDS_WITH_PUNCTUATION = /[.!?…:;,)"'»”]$/;
const DOUBLED_PERIOD = /(?<![.…])\.\.(?!\.)/g;
const TYPOGRAPHIC_HYPHEN = /[\u2010\u2011]/g;
const PUNCTUATION_GAP = /\s+([.,;:!?])(?![\p{L}\p{N}])/gu;

const closeLine = (line: string): string => {
  const trimmed = line.trim();
  if (!trimmed || LINE_ENDS_WITH_PUNCTUATION.test(trimmed)) return trimmed;
  return `${trimmed}.`;
};

const withoutEmphasis = (text: string): string => {
  let previous: string;
  let current = text.replace(STRONG_EMPHASIS, '$1$3');
  do {
    previous = current;
    current = current.replace(EMPHASIS, '$1$3');
  } while (current !== previous);
  return current.replace(STRAY_EMPHASIS, '');
};

const spokenMath = (body: string): string =>
  body
    .replace(LATEX_COMMAND, ' ')
    .replace(BRACES, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const withoutMath = (text: string): string =>
  text
    .replace(DISPLAY_MATH, ' ')
    .replace(PAREN_MATH, (_, body: string) => spokenMath(body))
    .replace(DOLLAR_MATH, (whole, body: string) =>
      MATH_SIGNAL.test(body) ? spokenMath(body) : whole
    )
    .replace(BARE_LATEX, (_, args: string) => ` ${spokenMath(args)} `);

const shieldInlineCode = (text: string, stash: string[]): string =>
  text.replace(INLINE_CODE, (_, code: string) => {
    stash.push(code);
    return `${SHIELD_OPEN}${stash.length - 1}${SHIELD_CLOSE}`;
  });

const restoreInlineCode = (text: string, stash: string[]): string =>
  text.replace(SHIELDED, (_, index: string) => stash[Number(index)] ?? '');

const HIGH_SURROGATE_START = 0xd800;
const HIGH_SURROGATE_END = 0xdbff;

const endsInsideSurrogatePair = (text: string, end: number): boolean => {
  const code = text.charCodeAt(end - 1);
  return code >= HIGH_SURROGATE_START && code <= HIGH_SURROGATE_END;
};

const cutAtWord = (text: string, limit: number): string => {
  const end = endsInsideSurrogatePair(text, limit) ? limit - 1 : limit;
  const head = text.slice(0, end);
  const lastSpace = head.lastIndexOf(' ');
  return (lastSpace > 0 ? head.slice(0, lastSpace) : head).trim();
};

const cutAtWhitespace = (text: string, limit: number): string => {
  const end = endsInsideSurrogatePair(text, limit) ? limit - 1 : limit;
  const head = text.slice(0, end);
  if (/\s/.test(text.charAt(end))) return head;
  const lastBreak = head.search(/\s\S*$/);
  return lastBreak > 0 ? head.slice(0, lastBreak) : head;
};

const withinPreCleanLimit = (text: string): string =>
  text.length <= PRE_CLEAN_MAX_CHARACTERS
    ? text
    : cutAtWhitespace(text, PRE_CLEAN_MAX_CHARACTERS);

export const cutAtSentence = (text: string, limit: number): string => {
  if (text.length <= limit) return text;
  const window = text.slice(0, limit + SENTENCE_LOOKAHEAD_CHARACTERS);
  const lastEnd = sentenceEnds(window)
    .filter((index) => index <= limit)
    .pop();
  if (lastEnd !== undefined) return text.slice(0, lastEnd).trim();
  return cutAtWord(text, limit);
};

export const cleanForSpeech = (
  text: string,
  limit: number = MAX_SPOKEN_CHARACTERS
): string => {
  if (!text) return '';

  const codeSpans: string[] = [];
  const unfenced = withinPreCleanLimit(
    stripSpecialTokens(stripThinkBlocks(text))
  ).replace(FENCED_CODE_BLOCK, '$1');
  const plain = stripCitations(
    withoutMath(shieldInlineCode(unfenced, codeSpans))
  )
    .replace(TABLE_RULE, '')
    .replace(TABLE_ROW, '')
    .replace(LINK_DEFINITION, '')
    .replace(FOOTNOTE_DEFINITION, '')
    .replace(IMAGE, '')
    .replace(INLINE_LINK, '$1')
    .replace(REFERENCE_LINK, '$1')
    .replace(HTML_TAG, '')
    .replace(BARE_URL, '')
    .replace(BARE_EMAIL, '')
    .replace(SOURCE_REFERENCE, '')
    .replace(FOOTNOTE_REFERENCE, '')
    .replace(SOURCE_MARKER, '')
    .replace(HORIZONTAL_RULE, '')
    .replace(HEADING_MARKER, '')
    .replace(BLOCKQUOTE_MARKER, '')
    .replace(LIST_MARKER, '')
    .replace(TASK_BOX, '')
    .replace(STRAY_BACKTICKS, '');

  const spoken = restoreInlineCode(
    withoutEmphasis(plain).replace(ESCAPED_PUNCTUATION, '$1'),
    codeSpans
  )
    .replace(EMOJI, ' ')
    .replace(TYPOGRAPHIC_HYPHEN, '-')
    .split('\n')
    .map(closeLine)
    .filter(Boolean)
    .join(' ')
    .replace(PUNCTUATION_GAP, '$1')
    .replace(DOUBLED_PERIOD, '.')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return cutAtSentence(spoken, limit);
};
