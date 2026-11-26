import type { Scenario } from './types';

const RETRY_TURN_TIMEOUT_MS = 60_000;

export const retryTimeoutMs = (scenario: Scenario): number =>
  Math.min(scenario.turnTimeoutMs, RETRY_TURN_TIMEOUT_MS);

export const BASE_CHAT_SCENARIO: Scenario = {
  id: 'base-chat',
  title: 'Base chat',
  turnTimeoutMs: 180_000,
  turns: [
    { prompt: 'cześć', language: 'pl', greeting: true },
    {
      prompt: 'Why do leaves change colour in autumn?',
      language: 'en',
    },
    { prompt: 'a dlaczego?', language: 'pl' },
    {
      prompt:
        'अच्छी नींद के लिए 7 सुझावों की सूची बनाइए। हर बिंदु के लिए एक शीर्षक लिखिए।',
      language: 'hi',
      expectListItems: 7,
    },
    {
      prompt:
        'Make a markdown table comparing the Sun, the Moon and Earth: diameter and distance from Earth.',
      language: 'en',
      expectTable: true,
    },
    { prompt: 'زمین سورج کے گرد کیوں گھومتی ہے؟', language: 'ur' },
  ],
};

export const SHORT_FACTS_SCENARIO: Scenario = {
  id: 'short-facts',
  title: 'Short facts',
  turnTimeoutMs: 90_000,
  turns: [
    { prompt: 'What is 2+2?', language: 'en', expectAnyOf: ['4', 'four'] },
    { prompt: 'Ile to jest 7 razy 8?', language: 'pl', expectAnyOf: ['56'] },
    {
      prompt: 'Can you count from 1 to 10 for me?',
      language: 'en',
      expectCountTo: 10,
    },
    {
      prompt: 'In which year did the Second World War end?',
      language: 'en',
      expectAnyOf: ['1945'],
    },
    { prompt: 'Wie viel ist 12 plus 30?', language: 'de', expectAnyOf: ['42'] },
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
  title: 'Document questions',
  turnTimeoutMs: 180_000,
  document: { name: 'harbor-lane-memo.txt', text: PROJECT_MEMO },
  turns: [
    {
      prompt: 'What is the codename of the project in this document?',
      language: 'en',
      expectAnyOf: ['Blue Heron'],
    },
    {
      prompt: 'How much money goes to new shelving?',
      language: 'en',
      expectAnyOf: ['6,200', '6 200', '6200', '6.200'],
    },
    {
      prompt:
        'Kto jest kierownikiem projektu i kiedy czytelnia zostanie ponownie otwarta?',
      language: 'pl',
      expectAnyOf: ['Wilk'],
    },
    {
      prompt: 'Where can books be returned during the works?',
      language: 'en',
      expectAnyOf: ['Mill Street', 'post office'],
    },
  ],
};

export const DEV_BENCHMARK_SCENARIOS: Scenario[] = [
  BASE_CHAT_SCENARIO,
  SHORT_FACTS_SCENARIO,
  DOCUMENT_SCENARIO,
];
