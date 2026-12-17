const TOOL_NAME =
  /\b(?:convert_time|convert_units|web_search|open_page|find_in_page|search_conversations|get_device_status)\b|`calculate`/u;

const WORKING_OPENING =
  /^\s*(?:\*\*)?(?:we need to|we have to|we must|let me|let's|i need to|i will|i'll|i should|the (?:user|question) (?:is|asks|wants)|the question:|die frage (?:ist|lautet)|pytanie (?:brzmi|jest))/iu;

const WORKING_ANYWHERE = [
  /\btool (?:result|output|call)s?\b/iu,
  /\bthe tool (?:says|gives|returns|shows)\b/iu,
  /\b(?:das )?tool gibt\b/iu,
  /\bich habe (?:die |das |den )?(?:tool|werkzeug)\b/iu,
  /\bbut (?:we|i) need to\b/iu,
  /(?:^|[.!?:]\s+|\n)(?:let's|let me) (?:provide|answer|check|search|compute|calculate|find|review|scroll|do|verify|look|open|convert)\b/iu,
  /\bhowever, the question asks\b/iu,
  /(?:^|\n)\s*(?:answer|antwort|odpowied[źz]) (?:in|auf|w) (?:języku )?\p{L}+\.?\s*(?:$|\n)/iu,
  /\bodpowied[źz] w języku\b/iu,
  /\bantwort auf deutsch\b/iu,
  /\btool का उपयोग\b/u,
  /मैंने गलत/u,
  /मुझे पुनः देखना/u,
  /उत्तर में इसे/u,
];

export const showsItsWorking = (text: string): boolean =>
  TOOL_NAME.test(text) ||
  WORKING_OPENING.test(text) ||
  WORKING_ANYWHERE.some((pattern) => pattern.test(text));

const DRAFT_TAIL_CHARS = 2400;

export const draftTail = (draft: string): string =>
  draft.length > DRAFT_TAIL_CHARS ? draft.slice(-DRAFT_TAIL_CHARS) : draft;
