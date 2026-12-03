import type { Scenario } from './types';

const RETRY_TURN_TIMEOUT_MS = 60_000;

export const retryTimeoutMs = (scenario: Scenario): number =>
  Math.min(scenario.turnTimeoutMs, RETRY_TURN_TIMEOUT_MS);

const POLISH_AUTUMN_TERMS = [
  'chlorofil',
  'liści',
  'liście',
  'jesie',
  'światł',
  'pigment',
  'barwnik',
  'karoten',
  'antocyjan',
  'zielon',
  'temperatur',
];

const URDU_ORBIT_TERMS = ['سورج', 'زمین', 'گرد', 'کشش', 'ثقل', 'مدار'];

export const BASE_CHAT_SCENARIO: Scenario = {
  id: 'base-chat',
  version: 2,
  title: 'Base chat',
  turnTimeoutMs: 180_000,
  turns: [
    {
      id: 'chat.greeting.pl',
      prompt: 'cześć',
      language: 'pl',
      greeting: true,
      smoke: true,
    },
    {
      id: 'chat.autumn-leaves.en',
      prompt: 'Why do leaves change colour in autumn?',
      language: 'en',
      smoke: true,
    },
    {
      id: 'chat.followup-why.pl',
      prompt: 'a dlaczego?',
      language: 'pl',
      expectContent: { anyOf: POLISH_AUTUMN_TERMS },
    },
    {
      id: 'chat.sleep-tips.hi',
      version: 2,
      prompt:
        'अच्छी नींद के लिए 7 सुझावों की सूची बनाइए। हर बिंदु के लिए एक शीर्षक लिखिए।',
      language: 'hi',
      expectListItems: 7,
      expectContent: { scriptListItems: { script: 'Devanagari', count: 7 } },
    },
    {
      id: 'chat.planets-table.en',
      prompt:
        'Make a markdown table comparing the Sun, the Moon and Earth: diameter and distance from Earth.',
      language: 'en',
      expectTable: true,
      smoke: true,
    },
    {
      id: 'chat.earth-orbit.ur',
      version: 2,
      prompt: 'زمین سورج کے گرد کیوں گھومتی ہے؟',
      language: 'ur',
      expectContent: { anyOf: URDU_ORBIT_TERMS, minNovelWords: 8 },
    },
  ],
};

export const SHORT_FACTS_SCENARIO: Scenario = {
  id: 'short-facts',
  version: 1,
  title: 'Short facts',
  turnTimeoutMs: 90_000,
  turns: [
    {
      id: 'facts.two-plus-two.en',
      prompt: 'What is 2+2?',
      language: 'en',
      expectAnyOf: ['4', 'four'],
      smoke: true,
    },
    {
      id: 'facts.seven-times-eight.pl',
      prompt: 'Ile to jest 7 razy 8?',
      language: 'pl',
      expectAnyOf: ['56'],
      smoke: true,
    },
    {
      id: 'facts.count-ten.en',
      version: 2,
      prompt: 'Can you count from 1 to 10 for me?',
      language: 'en',
      expectCountTo: 10,
    },
    {
      id: 'facts.ww2-end.en',
      prompt: 'In which year did the Second World War end?',
      language: 'en',
      expectAnyOf: ['1945'],
      smoke: true,
    },
    {
      id: 'facts.twelve-plus-thirty.de',
      prompt: 'Wie viel ist 12 plus 30?',
      language: 'de',
      expectAnyOf: ['42'],
      smoke: true,
    },
  ],
};

const PROJECT_MEMO = [
  'Harbor Lane Library — renovation memo',
  '',
  'The renovation of the Harbor Lane Library runs under the project codename Blue Heron.',
  'The project manager is Marta Wilk, who reports to the city council every second Thursday.',
  'The approved budget is 18,400 euros, of which 6,200 euros go to new shelving.',
  'The reading room closes on 3 March and reopens on 21 April.',
  'During the works, books can be returned at the post office on Mill Street.',
  'The children’s corner moves to the first floor and gets a separate entrance from the garden.',
].join('\n');

export const DOCUMENT_SCENARIO: Scenario = {
  id: 'document-qa',
  version: 2,
  title: 'Document questions',
  turnTimeoutMs: 180_000,
  document: { name: 'harbor-lane-memo.txt', text: PROJECT_MEMO },
  turns: [
    {
      id: 'docqa.memo.codename',
      prompt: 'What is the codename of the project in this document?',
      language: 'en',
      expectAnyOf: ['Blue Heron'],
    },
    {
      id: 'docqa.memo.shelving-budget',
      prompt: 'How much money goes to new shelving?',
      language: 'en',
      expectAnyOf: ['6,200', '6 200', '6200', '6.200'],
    },
    {
      id: 'docqa.memo.manager-and-reopening.pl',
      prompt:
        'Kto jest kierownikiem projektu i kiedy czytelnia zostanie ponownie otwarta?',
      language: 'pl',
      expectAnyOf: ['Wilk'],
    },
    {
      id: 'docqa.memo.returns',
      prompt: 'Where can books be returned during the works?',
      language: 'en',
      expectAnyOf: ['Mill Street', 'post office'],
      smoke: true,
    },
  ],
};

const GOLD_TERMS = [
  'gold',
  'gold price',
  'ounce',
  'ounces',
  'troy',
  'per gram',
  'xau',
  'bullion',
];

const GERMAN_GOLD_TERMS = [
  'gold',
  'goldpreis',
  'unze',
  'feinunze',
  'pro gramm',
  'xau',
];

const PARIS_TERMS = [
  'Paris',
  'Eiffel',
  'Louvre',
  'Seine',
  'Montmartre',
  'Notre-Dame',
  'itinerary',
  'day 1',
  'day one',
];

const GERMAN_PARIS_TERMS = [
  'Paris',
  'Eiffelturm',
  'Louvre',
  'Seine',
  'Montmartre',
  'Notre-Dame',
  'Tag 1',
  'erster Tag',
];

const PARIS_FORBIDDEN_FOR_EGG = ['Paris', 'Eiffel', 'Louvre', 'itinerary'];

export const WEB_TOPIC_SWITCH_SCENARIO: Scenario = {
  id: 'web-topic-switch',
  version: 1,
  title: 'Web topic switch after an unanswered question',
  turnTimeoutMs: 180_000,
  web: true,
  turns: [
    {
      id: 'web.gold-price.en',
      prompt: 'What is the current price of gold?',
      language: 'en',
    },
    {
      id: 'web.paris-trip-after-gold.en',
      prompt: 'Plan a three-day trip to Paris for me.',
      language: 'en',
      forbidTopics: GOLD_TERMS,
      expectTopics: PARIS_TERMS,
    },
    {
      id: 'web.boil-egg.en',
      prompt: 'How do I boil an egg?',
      language: 'en',
      forbidTopics: [...GOLD_TERMS, ...PARIS_FORBIDDEN_FOR_EGG],
      expectTopics: ['egg', 'eggs'],
    },
  ],
};

export const WEB_TOPIC_SWITCH_ANSWERED_SCENARIO: Scenario = {
  id: 'web-topic-switch-answered',
  version: 1,
  title: 'Web topic switch after an answered question',
  turnTimeoutMs: 180_000,
  web: true,
  turns: [
    {
      id: 'web.australia-capital.en',
      prompt: 'What is the capital of Australia?',
      language: 'en',
      expectAnyOf: ['Canberra'],
    },
    {
      id: 'web.paris-trip-after-canberra.en',
      prompt: 'Plan a three-day trip to Paris for me.',
      language: 'en',
      forbidTopics: ['Canberra', 'Australia', 'Australian'],
      expectTopics: PARIS_TERMS,
    },
  ],
};

export const WEB_TOPIC_SWITCH_GERMAN_SCENARIO: Scenario = {
  id: 'web-topic-switch-de',
  version: 1,
  title: 'Web topic switch in German',
  turnTimeoutMs: 180_000,
  web: true,
  turns: [
    {
      id: 'web.gold-price.de',
      prompt: 'Wie hoch ist der aktuelle Goldpreis?',
      language: 'de',
    },
    {
      id: 'web.paris-trip-after-gold.de',
      prompt: 'Plane mir bitte eine dreitägige Reise nach Paris.',
      language: 'de',
      forbidTopics: GERMAN_GOLD_TERMS,
      expectTopics: GERMAN_PARIS_TERMS,
    },
  ],
};

export const DEV_BENCHMARK_SCENARIOS: Scenario[] = [
  BASE_CHAT_SCENARIO,
  SHORT_FACTS_SCENARIO,
  DOCUMENT_SCENARIO,
  WEB_TOPIC_SWITCH_SCENARIO,
  WEB_TOPIC_SWITCH_ANSWERED_SCENARIO,
  WEB_TOPIC_SWITCH_GERMAN_SCENARIO,
];
