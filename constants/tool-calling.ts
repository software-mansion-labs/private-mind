export const MAX_TOOL_ROUNDS = 3;
export const MAX_TOOL_CALLS_PER_ROUND = 2;
export const TOOL_RESULT_MAX_CHARS = 1500;
export const TOOL_ARGUMENT_PREVIEW_MAX_CHARS = 60;
export const TOOL_CALL_OPEN = '<tool_call>';
export const TOOL_CALL_CLOSE = '</tool_call>';
export const TOOL_USE_GUIDANCE =
  'You can call the tools below. Call one only when the question needs ' +
  'live information or exact arithmetic that you cannot know or work out ' +
  "reliably yourself, or the user's own calendar, contacts and messages. " +
  'Otherwise answer directly. Call a tool that acts (timer, reminder, ' +
  'music, flashlight, copy, open, message, email, call, calendar event) ' +
  'only when the user asks you to do ' +
  'it now; the user confirms it first. After a tool result, answer in the ' +
  'language the user wrote in, or the one they asked for, even when the ' +
  'result is in another language. Never say you did something (set, ' +
  'sent, added, opened) unless a tool result says it was done. Answer ' +
  'directly and briefly: no preamble, and do not describe your steps, the ' +
  'tools or the information you were given.';
export const MAX_TOOLS_PER_TURN = 5;
export const toolPromptLayout: { stablePrefix: boolean } = {
  stablePrefix: false,
};
export const TURN_INSTRUCTIONS_OPEN = '[For this answer: ';
export const ALLOWED_TOOLS_NOTE_PATTERN =
  /\n*\((?:Tools for this message: [^)]*|Answer this message without calling a tool\.)\)\s*$/;
export const ALLOWED_TOOLS_NOTE = (names: string[]) =>
  names.length > 0
    ? `(Tools for this message: ${names.join(', ')}. Call no other tool.)`
    : '(Answer this message without calling a tool.)';
