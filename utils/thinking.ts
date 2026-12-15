import { THINK_CLOSE, THINK_OPEN } from '../constants/citations';
import { TOOL_CALL_OPEN } from '../constants/tool-calling';
import { isRepetitionFromTheStart } from './loopDetection';
import {
  extractQueryTerms,
  foldForMatching,
  segmentUnsegmentedScripts,
  stemPrefix,
} from './queryTerms';

export interface ThinkingParts {
  normalContent: string;
  thinkingContent: string | null;
  hasThinking: boolean;
  isThinkingComplete?: boolean;
  normalAfterThink?: string;
}

const normalizeThinkMarkup = (text: string): string => {
  const close = text.indexOf(THINK_CLOSE);
  if (close === -1) return text;

  const open = text.indexOf(THINK_OPEN);
  if (open !== -1 && open < close) return text;

  return `${THINK_OPEN}${text}`;
};

export const withTemplateThinkOpener = (text: string): string =>
  text.startsWith(THINK_OPEN) ? text : `${THINK_OPEN}${text}`;

export const hasUnclosedThink = (text: string): boolean =>
  text.split(THINK_OPEN).length > text.split(THINK_CLOSE).length;

export interface StrayThinkCloseCut {
  text: string;
  answerEnded: boolean;
}

export interface StrayThinkCloseFilter {
  push: (chunk: string) => string;
  finish: () => string;
  answerEnded: () => boolean;
  answerStart: () => number;
}

interface HeldTail {
  headTerms: Set<string>;
  headOpeningTerms: Set<string>;
  headClosingTerms: Set<string>;
  headFirstSentence: string;
  openingWords: number;
  headIsReasoning: boolean;
  nextListMarker: string | null;
}

type TailVerdict = 'undecided' | 'answer' | 'restated' | 'continuation';

const SENTENCE_END = /[.!?…。！？।॥۔؟]["'”’»)\]*_`]*$/u;
const SENTENCE_BREAK = /[.!?…。！？।॥۔؟]["'”’»)\]*_`]*(?=\s)/gu;
const SENTENCE_SEPARATOR = '\u0000';
const CLOSING_BRACKET_END = /[)\]}]$/u;
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/u;
const WORD = /[\p{L}\p{M}\p{N}]+/gu;
const REASONING_OPENER =
  /^[\s"'“*_]*(?:(?:okay|ok|alright|so|hmm|well)\b[\s,.!]*)?(?:the user\b|we (?:need|have|should|must|want)\b|i (?:need|have|should|must|want)\b|let me\b|let[’']s\b|let us\b)/iu;
const REASONING_SENTENCE =
  /(?:^|[.!?:]\s+|\n\s*)[\s"'“*_]*(?:the user (?:asked|asks|wants|is asking|said)\b|(?:so|thus|therefore),? (?:the )?(?:final )?answer\b|thus\b|therefore,? (?:i|we)\b|let me\b|let[’']s (?:verify|compute|check|craft|see|think|calculate|count|phrase|write)\b|i (?:should|will|need to|must) (?:answer|respond|reply|output|phrase|translate|list)\b|i[’']ll (?:answer|respond|reply|translate)\b|wait[,:!.]|actually,? (?:need|we|i)\b)/iu;
const LIST_MARKER = /^\s*(?:(\d+)([.)])|([-*•+]))\s/u;
const OPENING_MIN_WORDS = 12;
const SUBJECT_LEAD_TERMS = 2;
const SECOND_ANSWER_WINDOW_WORDS = 48;
const RESTATED_HEAD_TERMS_MIN_PERCENT = 60;
const TAIL_TERMS_FROM_HEAD_MIN_PERCENT = 60;
const SECOND_ANSWER_TERMS_FROM_HEAD_MIN_PERCENT = 33;

const soundsLikeReasoning = (text: string): boolean =>
  REASONING_OPENER.test(text) || REASONING_SENTENCE.test(text);

const endsAUnit = (visible: string): boolean => {
  const trimmed = visible.trimEnd();
  return (
    SENTENCE_END.test(trimmed) ||
    CLOSING_BRACKET_END.test(trimmed) ||
    THEMATIC_BREAK.test(lastLineOf(trimmed))
  );
};

const wordsOf = (text: string): string[] =>
  segmentUnsegmentedScripts(stripThinkMarkers(text).toLowerCase()).match(
    WORD
  ) ?? [];

const termsOf = (text: string): Set<string> =>
  new Set(
    [...extractQueryTerms(text)].map((term) =>
      stemPrefix(foldForMatching(term))
    )
  );

const isAtLeastPercent = (part: number, whole: number, percent: number) =>
  whole > 0 && part * 100 >= whole * percent;

const sentencesOf = (text: string): string[] =>
  text
    .replace(SENTENCE_BREAK, (end) => `${end}${SENTENCE_SEPARATOR}`)
    .split(SENTENCE_SEPARATOR);

const firstSentenceWords = (text: string): string =>
  sentencesOf(text)
    .map((sentence) => wordsOf(sentence).join(' '))
    .find((words) => words !== '') ?? '';

const contentSentenceTerms = (text: string): string[][] =>
  sentencesOf(text)
    .map((sentence) => [
      ...termsOf(
        wordsOf(sentence).slice(0, SECOND_ANSWER_WINDOW_WORDS).join(' ')
      ),
    ])
    .filter((terms) => terms.length > 0);

const countIn = (terms: string[], within: Set<string>): number =>
  terms.filter((term) => within.has(term)).length;

const overlapWithHead = (held: HeldTail, tailWords: string[]) => {
  const tailTerms = termsOf(tailWords.join(' '));
  const shared = [...tailTerms].filter((term) =>
    held.headTerms.has(term)
  ).length;
  return { shared, tailTerms: tailTerms.size };
};

const paraphrasesWholeHead = (held: HeldTail, tailWords: string[]): boolean => {
  const { shared, tailTerms } = overlapWithHead(held, tailWords);
  return (
    shared > 0 &&
    isAtLeastPercent(
      shared,
      held.headTerms.size,
      RESTATED_HEAD_TERMS_MIN_PERCENT
    ) &&
    isAtLeastPercent(shared, tailTerms, TAIL_TERMS_FROM_HEAD_MIN_PERCENT)
  );
};

const saysMostlyWhatHeadSaid = (
  held: HeldTail,
  tailWords: string[]
): boolean => {
  const { shared, tailTerms } = overlapWithHead(held, tailWords);
  return (
    shared > 0 &&
    isAtLeastPercent(
      shared,
      tailTerms,
      SECOND_ANSWER_TERMS_FROM_HEAD_MIN_PERCENT
    )
  );
};

const startsOverFromHeadsOpening = (held: HeldTail, tail: string): boolean => {
  const [opening = []] = contentSentenceTerms(tail);
  const leadsWithHeadsSubject = opening
    .slice(0, SUBJECT_LEAD_TERMS)
    .some((term) => held.headOpeningTerms.has(term));
  return (
    leadsWithHeadsSubject &&
    countIn(opening, held.headOpeningTerms) >=
      countIn(opening, held.headClosingTerms)
  );
};

const listMarkerOf = (line: string, step = 0): string | null => {
  const match = LIST_MARKER.exec(line);
  if (!match) return null;
  const [, number, punctuation, bullet] = match;
  return bullet ?? `${Number(number) + step}${punctuation}`;
};

const lastLineOf = (text: string): string =>
  text.trimEnd().split('\n').at(-1) ?? '';

const continuesHeadsList = (held: HeldTail, tail: string): boolean =>
  held.nextListMarker !== null && listMarkerOf(tail) === held.nextListMarker;

const repeatsHeadsFirstSentence = (held: HeldTail, tail: string): boolean =>
  held.headFirstSentence !== '' &&
  firstSentenceWords(tail) === held.headFirstSentence;

const opensAToolCall = (tail: string): boolean =>
  tail.trimStart().startsWith(TOOL_CALL_OPEN);

const judgeTail = (
  held: HeldTail,
  tail: string,
  finished: boolean
): TailVerdict => {
  if (opensAToolCall(tail)) return 'answer';
  if (continuesHeadsList(held, tail)) return 'continuation';
  const words = wordsOf(tail);
  if (finished && words.length === 0) return 'continuation';
  if (!finished && words.length <= held.openingWords) return 'undecided';
  if (repeatsHeadsFirstSentence(held, tail)) return 'restated';
  const opening = words.slice(0, held.openingWords);
  if (paraphrasesWholeHead(held, opening)) return 'restated';
  if (!saysMostlyWhatHeadSaid(held, opening)) return 'answer';
  if (!finished && words.length <= SECOND_ANSWER_WINDOW_WORDS) {
    return 'undecided';
  }
  return startsOverFromHeadsOpening(held, tail) &&
    saysMostlyWhatHeadSaid(held, words.slice(0, SECOND_ANSWER_WINDOW_WORDS))
    ? 'restated'
    : 'answer';
};

const tailAfter = (head: string): HeldTail => {
  const sentences = contentSentenceTerms(head);
  return {
    headTerms: termsOf(head),
    headOpeningTerms: new Set(sentences.at(0)),
    headClosingTerms: new Set(sentences.at(-1)),
    headFirstSentence: firstSentenceWords(head),
    openingWords: Math.min(
      SECOND_ANSWER_WINDOW_WORDS,
      Math.max(OPENING_MIN_WORDS, wordsOf(head).length)
    ),
    headIsReasoning: soundsLikeReasoning(head),
    nextListMarker: listMarkerOf(lastLineOf(head), 1),
  };
};

const unfinishedTagStart = (text: string): number => {
  const earliest = Math.max(0, text.length - THINK_CLOSE.length + 1);
  for (let start = earliest; start < text.length; start += 1) {
    const rest = text.slice(start);
    if (THINK_CLOSE.startsWith(rest) || THINK_OPEN.startsWith(rest)) {
      return start;
    }
  }
  return text.length;
};

export const createStrayThinkCloseFilter = (): StrayThinkCloseFilter => {
  let pending = '';
  let said = '';
  let open = false;
  let held: HeldTail | null = null;
  let ended = false;
  let emitted = 0;
  let keptFrom = 0;

  const take = (length: number): string => {
    const taken = pending.slice(0, length);
    pending = pending.slice(length);
    return taken;
  };

  const sayOutsideThink = (text: string) => {
    if (!open) said += text;
  };

  const drain = (finished: boolean): string => {
    let out = '';
    for (;;) {
      if (held) {
        const verdict = judgeTail(held, pending, finished);
        if (verdict === 'undecided') return out;
        const headIsReasoning = held.headIsReasoning;
        held = null;
        if (verdict === 'restated' && !headIsReasoning) {
          ended = true;
          pending = '';
          return out;
        }
        if (verdict !== 'continuation') {
          keptFrom = emitted + out.length;
          said = '';
        }
      }
      const nextOpen = pending.indexOf(THINK_OPEN);
      const nextClose = pending.indexOf(THINK_CLOSE);
      if (nextOpen === -1 && nextClose === -1) {
        const text = take(
          finished ? pending.length : unfinishedTagStart(pending)
        );
        sayOutsideThink(text);
        return out + text;
      }
      if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
        sayOutsideThink(pending.slice(0, nextOpen));
        out += take(nextOpen + THINK_OPEN.length);
        open = true;
        continue;
      }
      if (open) {
        out += take(nextClose + THINK_CLOSE.length);
        open = false;
        continue;
      }
      const beforeClose = take(nextClose);
      take(THINK_CLOSE.length);
      said += beforeClose;
      out += beforeClose;
      if (endsAUnit(said)) held = tailAfter(said);
    }
  };

  const emit = (text: string): string => {
    emitted += text.length;
    return text;
  };

  return {
    push: (chunk) => {
      if (ended) return '';
      pending += chunk;
      return emit(drain(false));
    },
    finish: () => (ended ? '' : emit(drain(true))),
    answerEnded: () => ended,
    answerStart: () => keptFrom,
  };
};

const unclosedBlockAsAnswer = (held: string): string =>
  isRepetitionFromTheStart(held.trim()) ? '' : held;

export const createThinkingOffFilter = (): StrayThinkCloseFilter => {
  const strayClose = createStrayThinkCloseFilter();
  let pending = '';
  let inBlock = false;
  let shownAnything = false;
  let trimBeforeAnswer = false;

  const take = (length: number): string => {
    const taken = pending.slice(0, length);
    pending = pending.slice(length);
    return taken;
  };

  const show = (text: string): string => {
    const shown = trimBeforeAnswer ? text.trimStart() : text;
    if (!shown) return '';
    trimBeforeAnswer = false;
    shownAnything = shownAnything || shown.trim() !== '';
    return shown;
  };

  const drain = (finished: boolean): string => {
    let out = '';
    for (;;) {
      if (inBlock) {
        const close = pending.indexOf(THINK_CLOSE);
        if (close === -1) {
          if (!finished) return out;
          inBlock = false;
          return out + show(unclosedBlockAsAnswer(take(pending.length)));
        }
        take(close + THINK_CLOSE.length);
        inBlock = false;
        continue;
      }
      const open = pending.indexOf(THINK_OPEN);
      if (open === -1) {
        const length = finished ? pending.length : unfinishedTagStart(pending);
        return out + show(take(length));
      }
      out += show(take(open));
      take(THINK_OPEN.length);
      inBlock = true;
      trimBeforeAnswer = !shownAnything;
    }
  };

  return {
    push: (chunk) => {
      if (strayClose.answerEnded()) return '';
      pending += chunk;
      return strayClose.push(drain(false));
    },
    finish: () => strayClose.push(drain(true)) + strayClose.finish(),
    answerEnded: strayClose.answerEnded,
    answerStart: strayClose.answerStart,
  };
};

const cutWith = (
  filter: StrayThinkCloseFilter,
  text: string
): StrayThinkCloseCut => {
  const shown = filter.push(text) + filter.finish();
  const start = filter.answerStart();
  return {
    text: start === 0 ? shown : shown.slice(start).trimStart(),
    answerEnded: filter.answerEnded(),
  };
};

export const cutAtStrayThinkClose = (text: string): StrayThinkCloseCut =>
  cutWith(createStrayThinkCloseFilter(), text);

export const cutThinkingOffAnswer = (text: string): StrayThinkCloseCut =>
  cutWith(createThinkingOffFilter(), text);

export const stripThinkMarkers = (text: string): string =>
  text.split(THINK_OPEN).join('').split(THINK_CLOSE).join('');

export const parseThinkingContent = (text: string): ThinkingParts => {
  const source = normalizeThinkMarkup(text);
  const thinkStartIndex = source.indexOf(THINK_OPEN);
  if (thinkStartIndex === -1) {
    return { normalContent: source, thinkingContent: null, hasThinking: false };
  }

  const [normalBeforeThink = '', ...afterSegments] =
    outsideThinkSegments(source);
  const thinkEndIndex = source.indexOf(THINK_CLOSE);

  if (thinkEndIndex === -1) {
    return {
      normalContent: normalBeforeThink,
      thinkingContent: source.slice(thinkStartIndex + THINK_OPEN.length),
      hasThinking: true,
      isThinkingComplete: false,
      normalAfterThink: '',
    };
  }

  return {
    normalContent: normalBeforeThink,
    thinkingContent: thinkBlocksText(source),
    hasThinking: true,
    isThinkingComplete: true,
    normalAfterThink: afterSegments.join(''),
  };
};

export const outsideThinkSegments = (text: string): string[] => {
  const source = normalizeThinkMarkup(text);
  const segments: string[] = [];
  let cursor = 0;
  let open = source.indexOf(THINK_OPEN);

  while (open !== -1) {
    segments.push(source.slice(cursor, open));
    const close = source.indexOf(THINK_CLOSE, open + THINK_OPEN.length);
    if (close === -1) return segments;
    cursor = close + THINK_CLOSE.length;
    open = source.indexOf(THINK_OPEN, cursor);
  }

  segments.push(source.slice(cursor));
  return segments;
};

export const stripThinkBlocks = (text: string): string =>
  outsideThinkSegments(text).join('').trim();

export const unclosedThinkText = (text: string): string => {
  const source = normalizeThinkMarkup(text);
  const open = source.lastIndexOf(THINK_OPEN);
  if (open === -1) return '';
  const contentStart = open + THINK_OPEN.length;
  return source.indexOf(THINK_CLOSE, contentStart) === -1
    ? source.slice(contentStart)
    : '';
};

export const unclosedThinkAsAnswer = (text: string): string => {
  const source = normalizeThinkMarkup(text);
  const open = source.lastIndexOf(THINK_OPEN);
  if (open === -1) return text;
  const contentStart = open + THINK_OPEN.length;
  if (source.indexOf(THINK_CLOSE, contentStart) !== -1) return text;
  return `${source.slice(0, open)}${source.slice(contentStart).trimStart()}`;
};

export const mapOutsideThink = (
  text: string,
  transform: (segment: string) => string
): string => {
  const source = normalizeThinkMarkup(text);
  const parts: string[] = [];
  let cursor = 0;
  let open = source.indexOf(THINK_OPEN);

  while (open !== -1) {
    parts.push(transform(source.slice(cursor, open)));
    const close = source.indexOf(THINK_CLOSE, open + THINK_OPEN.length);
    if (close === -1) {
      parts.push(source.slice(open));
      return parts.join('');
    }
    cursor = close + THINK_CLOSE.length;
    parts.push(source.slice(open, cursor));
    open = source.indexOf(THINK_OPEN, cursor);
  }

  parts.push(transform(source.slice(cursor)));
  return parts.join('');
};

export const thinkBlocksText = (text: string): string => {
  const source = normalizeThinkMarkup(text);
  const blocks: string[] = [];
  let open = source.indexOf(THINK_OPEN);

  while (open !== -1) {
    const contentStart = open + THINK_OPEN.length;
    const close = source.indexOf(THINK_CLOSE, contentStart);
    if (close === -1) {
      blocks.push(source.slice(contentStart));
      break;
    }
    blocks.push(source.slice(contentStart, close));
    open = source.indexOf(THINK_OPEN, close + THINK_CLOSE.length);
  }

  return blocks.join('\n\n').trim();
};
