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
export const MAX_WEB_AGENT_ROUNDS = 8;
export const WEB_BROWSING_GUIDANCE =
  'To answer from the web, work step by step: call web_search, then ' +
  'open_page with a result number to read a page. Every page lists ' +
  'numbered links; call open_page with one of those numbers to follow it, ' +
  'or find_in_page to look for a word on the open page. When you already ' +
  'know the address (for example https://github.com/owner/repo), open it ' +
  'directly. Do not answer from the snippets alone when a page can be ' +
  'opened. Stop as soon as the pages you read answer the question, then ' +
  'answer in the language of the question, using only what the pages say.';
