export const MAX_TOOL_ROUNDS = 3;
export const MAX_TOOL_CALLS_PER_ROUND = 2;
export const TOOL_RESULT_MAX_CHARS = 1500;
export const TOOL_ARGUMENT_PREVIEW_MAX_CHARS = 60;
export const TOOL_CALL_OPEN = '<tool_call>';
export const TOOL_CALL_CLOSE = '</tool_call>';
export const TOOL_USE_GUIDANCE =
  'You can call the tools below. Call one only when the question needs ' +
  'live information or exact arithmetic that you cannot know or work out ' +
  'reliably yourself. Otherwise answer directly. Call a tool that acts ' +
  '(timer, reminder, copy, open) only when the user asks you to do it now; ' +
  'the user confirms it first. After a tool result, answer the question in ' +
  'its own language using that result.';
export const MAX_TOOLS_PER_TURN = 5;
export const WEB_AGENT_SEARCH_READ_PAGES = 3;
export const MAX_WEB_AGENT_ROUNDS = 8;
export const COMPACT_WEB_AGENT_ROUNDS = 4;
export const COMPACT_WEB_AGENT_SEARCH_READ_PAGES = 1;
export const WEB_AGENT_PROMPT_RESERVE_TOKENS = 1600;
export const COMPACT_WEB_AGENT_PROMPT_RESERVE_TOKENS = 900;
export const COMPACT_WEB_AGENT_TOOLS = ['web_search', 'open_page'];
export const WEB_AGENT_CHECK_IN_MS = 75_000;
export const WEB_AGENT_CHECK_IN_REPLY_MS = 30_000;
export const WEB_AGENT_SIGN_IN_REPLY_MS = 60_000;
export const NEARBY_PLACE_GUIDANCE =
  'The user asks about something near them, and you cannot see where they ' +
  'are. If neither the question nor the conversation names a city, ' +
  'district or address, do not call any tool: reply with one short ' +
  'question asking where to look, in the language of the question. If a ' +
  'place is named, search around that place.';

export const WEB_BROWSING_GUIDANCE =
  'To answer from the web, work step by step: call web_search with the ' +
  "user's own words, then open_page with a result number to read a page. " +
  'Prefer the official site of the place, product or project. Every page ' +
  'lists numbered links; call open_page with one of those numbers to ' +
  'follow it, or find_in_page to look for a word on the open page. When you ' +
  'already know the address (for example https://github.com/owner/repo), ' +
  'open it directly. For prices, opening hours, menus and specifications, ' +
  'open the page before answering: a result excerpt can belong to a ' +
  'different product or date. Stop as soon as the pages you read answer the ' +
  'question, then answer in the language of the question. Use only what ' +
  'the pages say: copy every number, price, date and time exactly as the ' +
  'page writes it, together with what it refers to. If the question takes ' +
  'for granted something the pages do not show, such as an event that did ' +
  'not happen, say the pages do not confirm it instead of explaining it.';

export const COMPACT_WEB_BROWSING_GUIDANCE =
  "To answer from the web: call web_search with the user's own words, then " +
  'open_page with a result number to read that page. Prefer the official ' +
  'site. Answer as soon as a page answers the question, in the language of ' +
  'the question, copying numbers, prices, dates and times exactly as the ' +
  'page writes them.';
