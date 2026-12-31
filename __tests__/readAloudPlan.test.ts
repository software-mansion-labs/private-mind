import { REVERB_LANGUAGES } from 'react-native-executorch';
import {
  READ_ALOUD_PREVIEW_SENTENCES,
  READ_ALOUD_VOICES,
} from '../constants/read-aloud';
import {
  expectedAnswerLanguageOf,
  isReadAloudLanguage,
  readAloudPlanFor,
} from '../utils/read-aloud/readAloudPlan';
import type { Message } from '../database/chatRepository';

const answer = (content: string) => ({
  role: 'assistant' as const,
  content,
});

describe('readAloudPlanFor', () => {
  it('names the language and its preset voice for an English answer', () => {
    const plan = readAloudPlanFor(
      answer('The weather today is sunny and the temperature will be warm.')
    );
    expect(plan).toEqual({
      text: 'The weather today is sunny and the temperature will be warm.',
      language: 'en',
      voice: READ_ALOUD_VOICES.en,
    });
  });

  it('recognises a Polish answer', () => {
    const plan = readAloudPlanFor(
      answer('Dzisiaj jest ładna pogoda, a jutro będzie jeszcze cieplej.')
    );
    expect(plan?.language).toBe('pl');
    expect(plan?.voice).toBe(READ_ALOUD_VOICES.pl);
  });

  it('reads a Polish answer that carries a few stray CJK characters', () => {
    const plan = readAloudPlanFor({
      role: 'assistant',
      content:
        'Niebo jest niebieskie dzięki światłu słonecznemu, które jest rozpraszane w atmosferze. Jego długa 成分 fala rozprasza się słabiej niż krótka.',
    });

    expect(plan?.language).toBe('pl');
    expect(plan?.text).not.toMatch(/成分/);
  });

  it('closes the gap and the empty brackets a dropped foreign name leaves', () => {
    const plan = readAloudPlanFor(
      answer(
        'The novel by Dostoevsky (Достоевский) was written in the nineteenth century by a famous author, and readers still talk about it in schools and libraries all around the world today.'
      )
    );
    expect(plan?.text).toBe(
      'The novel by Dostoevsky was written in the nineteenth century by a famous author, and readers still talk about it in schools and libraries all around the world today.'
    );
  });

  it('removes nested emptied brackets and tightens punctuation', () => {
    const plan = readAloudPlanFor(
      answer(
        'The famous capital city is Moscow ([Москва]) , which is a very large and busy place.'
      )
    );
    expect(plan?.text).toBe(
      'The famous capital city is Moscow, which is a very large and busy place.'
    );
  });

  it('keeps an English answer that uses Greek letters as symbols', () => {
    const plan = readAloudPlanFor(
      answer(
        'The angle θ and the wavelength λ are related by α = β in this simple model of the whole system.'
      )
    );
    expect(plan?.language).toBe('en');
    expect(plan?.text).toBe(
      'The angle and the wavelength are related by = in this simple model of the whole system.'
    );
  });

  it('keeps an English answer written with mathematical alphanumeric symbols', () => {
    const plan = readAloudPlanFor(
      answer(
        'Let \u{1D465} and \u{1D466} be two numbers whose sum is ten and whose product is twenty one in total.'
      )
    );
    expect(plan?.language).toBe('en');
    expect(plan?.text).not.toMatch(/[\u{1D400}-\u{1D7FF}]/u);
  });

  it('still offers nothing when a Greek word carries the answer', () => {
    expect(
      readAloudPlanFor(
        answer('Καλημέρα σε όλους, σήμερα έχει πολύ ωραίο καιρό και ήλιο.')
      )
    ).toBeNull();
  });

  it('still offers nothing when a long foreign phrase is more than a tenth of the letters', () => {
    expect(
      readAloudPlanFor(
        answer('The Russian phrase Доброе утро всем means good morning to all.')
      )
    ).toBeNull();
  });

  it('offers nothing when another script carries the answer', () => {
    expect(
      readAloudPlanFor({
        role: 'assistant',
        content: '天空是蓝色的，因为 Rayleigh 散射使短波长的光更容易散射。',
      })
    ).toBeNull();
  });

  it('recognises a German answer', () => {
    const plan = readAloudPlanFor(
      answer('Das Wetter ist heute schön und morgen wird es wärmer.')
    );
    expect(plan?.language).toBe('de');
  });

  it('offers nothing for a language Reverb does not speak', () => {
    expect(
      readAloudPlanFor(answer('Сегодня хорошая погода и завтра будет теплее.'))
    ).toBeNull();
    expect(
      readAloudPlanFor(
        answer('今日は天気が良くて、明日はもっと暖かくなります。')
      )
    ).toBeNull();
  });

  it('offers nothing for a user message', () => {
    expect(
      readAloudPlanFor({ role: 'user', content: 'What is the weather today?' })
    ).toBeNull();
  });

  it('offers nothing when only code or thinking is left', () => {
    expect(readAloudPlanFor(answer('```\nconst a = 1;\n```'))).toBeNull();
    expect(readAloudPlanFor(answer('<think>hmm</think>'))).toBeNull();
  });

  it('speaks the cleaned text, not the markdown', () => {
    const plan = readAloudPlanFor(
      answer('## Weather\n\nToday is **sunny** and the sky is clear [1].')
    );
    expect(plan?.text).toBe('Weather. Today is sunny and the sky is clear.');
  });
});

describe('isReadAloudLanguage', () => {
  it('accepts exactly the seven Reverb languages', () => {
    for (const code of ['de', 'en', 'es', 'fr', 'it', 'pl', 'pt']) {
      expect(isReadAloudLanguage(code)).toBe(true);
    }
    for (const code of ['nl', 'ru', 'toString', '']) {
      expect(isReadAloudLanguage(code)).toBe(false);
    }
  });
});

describe('readAloudPlanFor with chosen voices', () => {
  const english =
    'The weather today is sunny and the temperature will be warm.';

  it('speaks with the voice chosen for the language', () => {
    expect(
      readAloudPlanFor(answer(english), { en: 'en_male_narrator_2' })?.voice
    ).toBe('en_male_narrator_2');
  });

  it('speaks with a custom voice when that is the choice', () => {
    expect(
      readAloudPlanFor(answer(english), { en: 'custom:abc123' })?.voice
    ).toBe('custom:abc123');
  });

  it('keeps the default voice when the choice belongs to another language', () => {
    expect(
      readAloudPlanFor(answer(english), { en: 'de_male_standard' })?.voice
    ).toBe(READ_ALOUD_VOICES.en);
  });

  it('keeps the default voice when the choice is not a voice at all', () => {
    expect(readAloudPlanFor(answer(english), { en: 'nobody' })?.voice).toBe(
      READ_ALOUD_VOICES.en
    );
  });
});

describe('the stray-script rule', () => {
  it.each([...REVERB_LANGUAGES])(
    'still reads %s: if this fails, a non-Latin language was added and the stray-script rule in readAloudPlan must be revisited',
    (language) => {
      const plan = readAloudPlanFor(
        answer(READ_ALOUD_PREVIEW_SENTENCES[language])
      );
      expect(plan?.language).toBe(language);
    }
  );
});

describe('readAloudPlanFor while the answer is still being written', () => {
  const OPENING = 'To brew good tea, use a fresh, high-quality';

  it('reads the first words in the language the answer is expected in', () => {
    expect(readAloudPlanFor(answer(OPENING), {}, 'en')).toEqual(
      expect.objectContaining({ language: 'en', voice: READ_ALOUD_VOICES.en })
    );
  });

  it('speaks the expected language with the voice chosen for it', () => {
    const plan = readAloudPlanFor(
      answer('Aby zaparzyć dobrą herbatę,'),
      { pl: 'pl_male_standard' },
      'pl'
    );
    expect(plan).toEqual(
      expect.objectContaining({ language: 'pl', voice: 'pl_male_standard' })
    );
  });

  it('still offers nothing before a single spoken character arrived', () => {
    expect(readAloudPlanFor(answer(''), {}, 'en')).toBeNull();
  });
});

describe('expectedAnswerLanguageOf', () => {
  const asked = (...questions: string[]): Message[] =>
    questions.map(
      (content, i) =>
        ({
          id: i + 1,
          role: 'user',
          content,
          chatId: 1,
          timestamp: i,
        }) as Message
    );

  it('expects English after an English question', () => {
    expect(
      expectedAnswerLanguageOf(
        asked('How do I brew good tea? Answer in four sentences.')
      )
    ).toBe('en');
  });

  it('expects Polish after a Polish question', () => {
    expect(
      expectedAnswerLanguageOf(
        asked('Jak zaparzyć dobrą herbatę? Odpowiedz w czterech zdaniach.')
      )
    ).toBe('pl');
  });

  it('leaves the language to the answer when the question asks for another one', () => {
    expect(
      expectedAnswerLanguageOf(
        asked('Przetłumacz na niemiecki: dzień dobry, jak się masz?')
      )
    ).toBeNull();
  });

  it('leaves the language to the answer when the question is in a language Reverb does not speak', () => {
    expect(
      expectedAnswerLanguageOf(asked('Hoe zet ik een goede kop thee?'))
    ).toBeNull();
  });
});
