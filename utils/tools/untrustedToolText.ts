import { TOOL_CALL_CLOSE, TOOL_CALL_OPEN } from '../../constants/tool-calling';
import { stripEverySpecialToken } from '../specialTokens';
import { sanitizeUntrustedText } from '../web/security/untrustedContent';

const TOOL_CALL_TAGS = [TOOL_CALL_OPEN, TOOL_CALL_CLOSE];

const withoutToolCallTags = (text: string): string => {
  let out = text;
  while (TOOL_CALL_TAGS.some((tag) => out.includes(tag))) {
    out = TOOL_CALL_TAGS.reduce((acc, tag) => acc.split(tag).join(''), out);
  }
  return out;
};

export const untrustedToolText = (text: string): string => {
  let out = sanitizeUntrustedText(text);
  for (;;) {
    const cleaned = withoutToolCallTags(stripEverySpecialToken(out));
    if (cleaned === out) return out;
    out = cleaned;
  }
};

export const untrustedToolLine = (text: string): string =>
  untrustedToolText(text).replace(/\s+/g, ' ').trim();
