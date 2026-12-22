const TOOL_NAME =
  /\b(?:web_)?(?:convert_time|convert_units|web_search|open_page|find_in_page|search_conversations|get_device_status)\b|`calculate`/u;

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
  /\b(?:i'll|i will) (?:answer|phrase|write|say|respond|reply)(?: (?:it|this|that|with))?\s*:/iu,
  /(?:^|\n)\s*(?:answer|antwort|odpowied[źz]) (?:in|auf|w) (?:języku )?\p{L}+\.?\s*(?:$|\n)/iu,
  /\bodpowied[źz] w języku\b/iu,
  /\bantwort auf deutsch\b/iu,
  /<\/?tool_call>|```\s*tool_?call\b/iu,
  /\bw tekście (?:strony )?widać/iu,
  /\btool-?(?:antwort|ergebnis|ausgabe|aufruf)/iu,
  /(?:^|[.!?:]\s+|\n)(?:otworzę|otwieram|zobaczę|sprawdzę|przewinę|wyszukam|poszukam) (?:wynik|stron[ęy]|na stronie|w wynikach|w sieci|w internecie)/iu,
  /(?:^|[.!?]\s+|\n)odpowiadam:/iu,
  /\bich habe (?:die |das |den )?(?:seite|webseite|ergebnis|link|treffer)\b[^.!?\n]{0,80}\b(?:geöffnet|aufgerufen|durchsucht|gelesen)/iu,
  /\bi (?:opened|searched|scrolled|clicked)\b[^.!?\n]{0,40}\b(?:result|page|link|site)\b/iu,
  /```(?:json)?\s*\{\s*"(?:name|function|arguments|query|target|from|to|time|duration|expression)"\s*:/iu,
  /\btool का उपयोग\b/u,
  /मैंने गलत/u,
  /मुझे पुनः देखना/u,
  /उत्तर में इसे/u,
];

const HYPHEN_VARIANTS = /[\u2010-\u2013]/gu;

export const showsItsWorking = (text: string): boolean => {
  const plain = text.replace(HYPHEN_VARIANTS, '-');
  return (
    TOOL_NAME.test(plain) ||
    WORKING_OPENING.test(plain) ||
    WORKING_ANYWHERE.some((pattern) => pattern.test(plain))
  );
};

const DRAFT_TAIL_CHARS = 2400;

export const draftTail = (draft: string): string =>
  draft.length > DRAFT_TAIL_CHARS ? draft.slice(-DRAFT_TAIL_CHARS) : draft;
