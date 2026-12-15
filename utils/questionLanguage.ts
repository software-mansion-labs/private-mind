import { NO_SEARCH_LEXICONS } from './web/noSearchLexicon';

export interface QuestionLanguage {
  code: string;
  name: string;
  script?: string;
  evidence?: number;
}

const NAMES: Record<string, string> = {
  pl: 'Polish',
  en: 'English',
  de: 'German',
  nl: 'Dutch',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  pt: 'Portuguese',
  ro: 'Romanian',
  cs: 'Czech',
  tr: 'Turkish',
  id: 'Indonesian',
  vi: 'Vietnamese',
  ru: 'Russian',
  uk: 'Ukrainian',
  hi: 'Hindi',
  bn: 'Bengali',
  ur: 'Urdu',
  ar: 'Arabic',
  fa: 'Persian',
  he: 'Hebrew',
  el: 'Greek',
  th: 'Thai',
  zh: 'Chinese',
  ja: 'Japanese',
  ko: 'Korean',
};

const SCRIPTS: Record<string, string> = {
  ru: 'Cyrillic script',
  uk: 'Cyrillic script',
  hi: 'Devanagari script',
  bn: 'Bengali script',
  ur: 'Arabic script',
  ar: 'Arabic script',
  fa: 'Arabic script',
  he: 'Hebrew script',
  el: 'Greek script',
  th: 'Thai script',
  zh: 'Chinese characters',
  ja: 'Japanese script',
  ko: 'Hangul',
};

const KANA = /[ぁ-ヺ]/;
const HAN = /[一-鿿]/;
const HANGUL = /[가-힣]/;
const DEVANAGARI = /[ऀ-ॿ]/;
const BENGALI = /[ঀ-৿]/;
const THAI = /[฀-๿]/;
const GREEK = /[ͰͲ-Ͽ]|[α-ωΑ-Ω]/;
const HEBREW = /[֐-׿]/;
const ARABIC_SCRIPT = /[؀-ۿ]/;
const CYRILLIC = /[Ѐ-ӿ]/;

const SCRIPT_GROUPS: [RegExp, string[]][] = [
  [HANGUL, ['ko']],
  [DEVANAGARI, ['hi']],
  [BENGALI, ['bn']],
  [THAI, ['th']],
  [HEBREW, ['he']],
  [GREEK, ['el']],
  [HAN, ['zh']],
  [ARABIC_SCRIPT, ['ar', 'fa', 'ur']],
  [CYRILLIC, ['ru', 'uk']],
];

const MIN_SCRIPT_CHARS = 2;

const PERSO_URDU_LETTERS =
  /[\u067E\u0686\u0698\u06A9\u06AF\u06CC\u06D2\u06D3\u06C1\u06C2\u06BA\u06BE\u0679\u0688\u0691]/gu;
const ARABIC_ONLY_LETTERS = /[\u0643\u064A]/gu;

const countOf = (text: string, letters: RegExp): number =>
  text.match(letters)?.length ?? 0;

const rulesOutArabic = (text: string): boolean =>
  countOf(text, PERSO_URDU_LETTERS) > countOf(text, ARABIC_ONLY_LETTERS);

const narrowedByLetters = (candidates: string[], text: string): string[] =>
  candidates.includes('ar') && rulesOutArabic(text)
    ? candidates.filter((code) => code !== 'ar')
    : candidates;

const fallbackWithinScript = (candidates: string[]): string | null => {
  if (candidates.includes('ar')) return 'ar';
  if (candidates.includes('ur')) return 'ur';
  return null;
};

const LATIN_CANDIDATES = [
  'en',
  'pl',
  'cs',
  'de',
  'nl',
  'fr',
  'es',
  'pt',
  'it',
  'ro',
  'tr',
  'id',
  'vi',
];

const LETTERS: Record<string, string> = {
  pl: 'ąęłżźśćń',
  cs: 'ěřůňďť',
  de: 'äöüß',
  tr: 'ığşçöü',
  fr: 'œùêîôâëïèàçé',
  it: 'èàòìùé',
  es: 'ñ¿¡áéíóú',
  pt: 'ãõçàêóáéíú',
  ro: 'ăîâșț',
  vi: 'ơưđạệếốộằ',
  nl: 'ĳ',
  ru: 'ыэъё',
  uk: 'іїєґ',
  ur: 'ٹڈڑںھےہپچژگ',
  fa: 'پچژگ',
};

export const WORDS: Record<string, string> = {
  en: 'who what which is are the how where when why today tomorrow now will latest current news weather price cost of and in for to my me it can do does much many time year best near open per about write story tell explain describe summarize this that these those you your we they have has would could should with from summarise translate give show help please thanks picture under dollars',
  pl: 'kto kim komu kogo co czego czemu jest są czy jak jaka jaki jakie gdzie kiedy ile dlaczego jutro dzisiaj dziś teraz aktualny obecny aktualna najnowsze wiadomości pogoda cena kurs koszt się masz hej cześć siema oraz dla mnie moje jak długo ile kosztuje na od do po za nie to który która które był była było byli były dokonał dokonała znajdź szukaj pokaż sprawdź podaj napisz wyjaśnij kup kupić zrobić działa najlepszy najlepsza najlepsze najtańszy najtańsza najdroższy najdroższa najdroższe największy największa najszybszy najnowszy sklep sklepie polsce polski wynosi opisz streść przetłumacz opowiedz pomóż proszę dzięki dziękuję zdjęcie hasło ustaw nastaw wyślij zadzwoń dodaj otwórz skopiuj przeczytaj odpisz przypomnij zapisz wpisz policz przelicz włącz wyłącz',
  cs: 'kdo co je jsou jak kde kdy proč dnes zítra teď zprávy počasí cena kolik stojí jaký jaká jaké nejnovější aktuální mi moje na od do po za to vysvětli napiš popiš shrň přelož řekni ukaž prosím děkuji tento tato toto obrázek heslo',
  de: 'wer was ist sind wie wo wann warum heute morgen jetzt aktuelle aktueller aktuelles nachrichten wetter preis kosten kostet der die das und für ich mein wieviel viel beantrage bekomme gibt pro erkläre erklär schreib schreibe beschreibe fasse übersetze erzähl erzähle gib zeig zeige hilf bitte danke dieses diese dieser bild ein eine einen mir zusammen',
  nl: 'wie wat welke is zijn hoe waar wanneer waarom vandaag morgen nu actuele nieuws weer prijs kosten kost het de een en voor ik mijn hoeveel krijg aanvragen per uit schrijf beschrijf samen vertaal vertel geef toon alsjeblieft bedankt dank deze dit afbeelding eenvoudig',
  fr: 'qui que quoi quel quelle est sont comment quand pourquoi aujourd hui demain maintenant actualités météo prix coût combien le les des du pour mon ma je faire montant moi toi cette ces cet nous vous elles avec dans décris raconte dis une écris traduis donne merci beaucoup blague petit simplement',
  es: 'quién quien qué cuál cual es son cómo como dónde donde cuándo cuando hoy mañana ahora noticias tiempo precio cuánto cuanto el los las del para mi yo hacer sacar escribe cuéntame dime muéstrame ayúdame gracias esto imagen contraseña',
  it: 'chi che cosa quale è sono come dove quando perché oggi domani adesso notizie meteo prezzo quanto costa il gli della per mio io prossima campionato richiedere spiega scrivi riassumi traduci dammi raccontami descrivi mostrami aiutami grazie questo questa immagine',
  pt: 'quem que qual é são como onde quando por hoje amanhã agora notícias tempo preço quanto custa custo os das para meu eu fazer tirar próximo salário mínimo imposto do da dos em no na uma tem escreva descreva resuma traduza senha isso isto imagem obrigado obrigada não',
  ro: 'cine ce care este sunt cum unde când de ce astăzi azi mâine acum știri vreme preț cât costă pentru meu eu face cum se obține scrie rezumă tradu descrie spune arată ajută mulțumesc această acest aceasta',
  tr: 'kim ne hangi nedir nasıl nerede ne zaman neden bugün yarın şimdi haberler hava durumu fiyat kaç kadar için benim ben nasıl alınır kuru ücreti açıkla yaz özetle çevir anlat göster yardım lütfen teşekkürler bu belge',
  id: 'siapa apa yang mana adalah bagaimana dimana kapan mengapa kenapa hari ini besok sekarang berita cuaca harga berapa untuk saya cara membuat mendapatkan terbaru jelaskan tulis ringkas terjemahkan ceritakan tunjukkan bantu tolong terima kasih gambar dengan tentang',
  vi: 'nào thế đâu khi tại sao hôm nay bây giờ tin tức thời tiết bao nhiêu tôi làm mới nhất không được giải thích viết tóm tắt dịch kể giúp cảm ơn này ảnh của',
  ru: 'кто что какой какая какое где когда почему сегодня завтра сейчас как новости погода цена сколько стоит для мне мой самый последние получить сделать составляет около это на по так его она объясни переведи расскажи помоги пожалуйста спасибо',
  uk: 'хто що який яка яке де коли чому сьогодні завтра зараз як новини погода ціна скільки коштує для мені мій найновіші отримати зробити поясни переклади розкажи допоможи будь ласка дякую це',
  ar: 'من ما هو هي كيف أين متى لماذا اليوم غدا الآن أخبار الطقس سعر كم كيفية أفضل هل في على هذا هذه التي الذي عن مع كان ليس يوجد حوالي اشرح اكتب ترجم لخص شكرا',
  fa: 'کیست چیست چطور چگونه کجا چرا امروز فردا اکنون الان اخبار هوا قیمت چند بهترین آیا است در از به این که را با برای هست نیست حدود دارد کجاست توضیح بده بنویس ترجمه کن لطفا ممنون',
  ur: 'کون کیا ہے ہیں کیسے کہاں کب کیوں آج کل ابھی خبریں موسم قیمت کتنی کتنا بہترین کے کی کا میں اور سے پر نہیں ہوتا تقریبا بتائیں لکھیں ترجمہ شکریہ',
};

const MARKS = /[̀-ͯ]/g;
const SPECIAL_FOLDS: Record<string, string> = {
  ł: 'l',
  ı: 'i',
  đ: 'd',
  ø: 'o',
  ß: 'ss',
  ħ: 'h',
  ی: 'ي',
  ى: 'ي',
  ک: 'ك',
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ة: 'ه',
};

const FOLDABLE = /[łıđøßħیىکأإآة]/g;

const fold = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFC')
    .replace(FOLDABLE, (char) => SPECIAL_FOLDS[char] ?? char)
    .normalize('NFD')
    .replace(MARKS, '');

const DIGRAPH_FOLDS: Record<string, string> = {
  ä: 'ae',
  ö: 'oe',
  ü: 'ue',
  ß: 'ss',
  å: 'aa',
  æ: 'ae',
  ø: 'oe',
};

const DIGRAPHABLE = /[äöüßåæø]/g;

const asciiDigraphs = (text: string): string =>
  text
    .toLowerCase()
    .replace(DIGRAPHABLE, (char) => DIGRAPH_FOLDS[char] ?? char);

const wordUnits = (value: string): string[] => {
  const units = new Set<string>();
  for (const source of [fold(value), fold(asciiDigraphs(value))]) {
    for (const word of source.split(/\s+/)) {
      if (word.length >= 2) units.add(word);
    }
  }
  return [...units];
};

const index = (source: Record<string, string>, split: 'words' | 'chars') => {
  const map = new Map<string, Set<string>>();
  for (const [code, value] of Object.entries(source)) {
    const units =
      split === 'words' ? wordUnits(value) : [...value.toLowerCase()];
    for (const unit of units) {
      const langs = map.get(unit) ?? new Set<string>();
      langs.add(code);
      map.set(unit, langs);
    }
  }
  return map;
};

const CURATED_WORD_INDEX = index(WORDS, 'words');
const LETTER_INDEX = index(LETTERS, 'chars');

const spellings = (value: string): Set<string> => {
  const words = new Set<string>();
  for (const word of value.toLowerCase().normalize('NFC').split(/\s+/)) {
    words.add(word);
    words.add(asciiDigraphs(word));
  }
  return words;
};

const SPELLINGS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(WORDS).map(([code, value]) => [code, spellings(value)])
);

const EXCLUSIVE_WEIGHT = 3;
const STEM_LENGTH = 4;

const STEM_INDEX = (() => {
  const map = new Map<string, [string, Set<string>][]>();
  for (const [word, langs] of CURATED_WORD_INDEX) {
    if (word.length < STEM_LENGTH) continue;
    const stem = word.slice(0, STEM_LENGTH);
    map.set(stem, [...(map.get(stem) ?? []), [word, langs]]);
  }
  return map;
})();

const inflectedLanguages = (token: string): Set<string> | undefined => {
  const entries = STEM_INDEX.get(token.slice(0, STEM_LENGTH));
  if (!entries) return undefined;
  const merged = new Set<string>();
  for (const [word, langs] of entries) {
    if (!token.startsWith(word)) continue;
    for (const code of langs) merged.add(code);
  }
  return merged.size > 0 ? merged : undefined;
};

const curatedLanguages = (unit: string): Set<string> | undefined =>
  CURATED_WORD_INDEX.get(unit) ??
  (unit.length > STEM_LENGTH ? inflectedLanguages(unit) : undefined);

const isOnlyRequestEvidence = (word: string): boolean =>
  wordUnits(word).every((unit) => !curatedLanguages(unit));

const requestWordsOf = (code: string): string => {
  const lexicon = NO_SEARCH_LEXICONS[code];
  if (!lexicon) return '';
  return [
    ...lexicon.taskVerbs,
    ...lexicon.makeVerbs,
    ...lexicon.writtenWorks,
    ...lexicon.opinionOpeners,
    ...lexicon.opinionPhrases,
  ]
    .flatMap((phrase) => phrase.split(/\s+/))
    .filter(isOnlyRequestEvidence)
    .join(' ');
};

const REQUEST_WORDS: Record<string, string> = Object.fromEntries(
  Object.keys(NAMES).map((code) => [code, requestWordsOf(code)])
);

const EVIDENCE_WORDS: Record<string, string> = Object.fromEntries(
  Object.keys(NAMES).map((code) => [
    code,
    `${WORDS[code] ?? ''} ${REQUEST_WORDS[code]}`.trim(),
  ])
);

const WORD_INDEX = index(EVIDENCE_WORDS, 'words');

const REQUEST_SPELLINGS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(REQUEST_WORDS).map(([code, value]) => [code, spellings(value)])
);

const spelledAsListed = (code: string, token: string): boolean => {
  if (REQUEST_SPELLINGS[code]?.has(token)) return true;
  const words = SPELLINGS[code];
  if (!words) return false;
  if (words.has(token)) return true;
  if (token.length <= STEM_LENGTH) return false;
  for (const word of words) {
    if (word.length >= STEM_LENGTH && token.startsWith(word)) return true;
  }
  return false;
};

const LETTERS_IN_OWN_WORDS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(WORDS).map(([code, value]) => [
    code,
    new Set(value.toLowerCase().normalize('NFC')),
  ])
);

const usesLetter = (code: string, letter: string): boolean =>
  !!LETTER_INDEX.get(letter)?.has(code) ||
  !!LETTERS_IN_OWN_WORDS[code]?.has(letter);

const withoutLanguagesLackingItsLetters = (
  langs: Set<string> | undefined,
  word: string
): Set<string> | undefined => {
  if (!langs) return langs;
  const distinctive = [...word].filter((char) => LETTER_INDEX.has(char));
  if (distinctive.length === 0) return langs;
  return new Set(
    [...langs].filter((code) =>
      distinctive.every((letter) => usesLetter(code, letter))
    )
  );
};

const wordLanguages = (token: string): Set<string> | undefined =>
  WORD_INDEX.get(token) ??
  (token.length > STEM_LENGTH ? inflectedLanguages(token) : undefined);

const longestEvidence = (
  codes: string[],
  longestHit: Map<string, number>
): string | null => {
  let best: string | null = null;
  let bestLength = 0;
  let tied = false;
  for (const code of codes) {
    const length = longestHit.get(code) ?? 0;
    if (length > bestLength) {
      best = code;
      bestLength = length;
      tied = false;
    } else if (length === bestLength) {
      tied = true;
    }
  }
  return tied ? null : best;
};

interface Candidate {
  code: string;
  evidence: number;
}

const pickCandidate = (
  question: string,
  candidates: string[]
): Candidate | null => {
  if (candidates.length === 1) return { code: candidates[0]!, evidence: 0 };
  const allowed = new Set(candidates);
  const score = new Map<string, number>();
  const exclusive = new Map<string, number>();
  const supporting = new Map<string, Set<string>>();
  const longestHit = new Map<string, number>();

  const decisive = (token: string): boolean =>
    token.length >= 3 || !/^[a-z]+$/.test(token);

  const credit = (
    langs: Set<string> | undefined,
    isDecisive: boolean,
    tokenLength: number,
    token = '',
    spelledIn: (code: string) => boolean = () => true,
    narrowToSpelled = false
  ) => {
    if (!langs) return;
    const matched = [...langs].filter((code) => allowed.has(code));
    const spelled = matched.filter(spelledIn);
    const hits = narrowToSpelled && spelled.length > 0 ? spelled : matched;
    if (hits.length === 0) return;
    const owned = hits.length === 1;
    for (const code of hits) {
      score.set(code, (score.get(code) ?? 0) + (owned ? EXCLUSIVE_WEIGHT : 1));
      if (token) {
        const seen = supporting.get(code) ?? new Set<string>();
        seen.add(token);
        supporting.set(code, seen);
      }
      longestHit.set(code, Math.max(longestHit.get(code) ?? 0, tokenLength));
      if (owned && isDecisive && spelledIn(code)) {
        exclusive.set(code, (exclusive.get(code) ?? 0) + 1);
      }
    }
  };

  const typed = question.toLowerCase().normalize('NFC');
  for (const raw of typed.split(/[^\p{L}\p{M}]+/u)) {
    for (const token of fold(raw).split(/[^\p{L}]+/u)) {
      if (token.length >= 2) {
        credit(
          withoutLanguagesLackingItsLetters(wordLanguages(token), raw),
          decisive(token),
          token.length,
          token,
          (code) => spelledAsListed(code, raw),
          WORD_INDEX.has(token)
        );
      }
    }
  }
  for (const char of new Set(question.toLowerCase())) {
    credit(LETTER_INDEX.get(char), true, EXCLUSIVE_WEIGHT, char);
  }

  let best: string | null = null;
  let bestScore = 0;
  let runnerUp = 0;
  for (const [code, value] of score) {
    if (value > bestScore) {
      runnerUp = bestScore;
      best = code;
      bestScore = value;
    } else if (value > runnerUp) {
      runnerUp = value;
    }
  }
  const found = (code: string | null): Candidate | null =>
    code ? { code, evidence: supporting.get(code)?.size ?? 0 } : null;

  if (!best) return null;
  if (bestScore === runnerUp) {
    const tied = [...score.entries()]
      .filter(([, value]) => value === bestScore)
      .map(([code]) => code);
    const withDecisive = tied.filter((code) => (exclusive.get(code) ?? 0) > 0);
    if (withDecisive.length === 1) return found(withDecisive[0]!);
    return found(
      longestEvidence(withDecisive.length > 1 ? withDecisive : tied, longestHit)
    );
  }
  if (exclusive.get(best)) return found(best);
  return bestScore >= EXCLUSIVE_WEIGHT && bestScore - runnerUp >= 2
    ? found(best)
    : null;
};

const named = (candidate: Candidate): QuestionLanguage => ({
  code: candidate.code,
  name: NAMES[candidate.code]!,
  ...(SCRIPTS[candidate.code] ? { script: SCRIPTS[candidate.code] } : {}),
  evidence: candidate.evidence,
});

export const languageOfCode = (
  code: string | null | undefined
): QuestionLanguage | null =>
  code && NAMES[code] ? named({ code, evidence: 0 }) : null;

const dominantScript = (question: string): string[] | null => {
  if (KANA.test(question)) return ['ja'];
  let best: string[] | null = null;
  let bestCount = MIN_SCRIPT_CHARS - 1;
  for (const [pattern, candidates] of SCRIPT_GROUPS) {
    let count = 0;
    for (const char of question) if (pattern.test(char)) count += 1;
    if (count > bestCount) {
      best = candidates;
      bestCount = count;
    }
  }
  return best;
};

const QUOTED = /["“”„«»][^"“”„«»]*["“”„«»]/g;
const HAS_LETTER = /\p{L}/u;

const withoutQuotedWords = (question: string): string => {
  const unquoted = question.replace(QUOTED, ' ');
  return HAS_LETTER.test(unquoted) ? unquoted : question;
};

export const scriptLanguagesOf = (question: string): string[] =>
  dominantScript(withoutQuotedWords(question)) ?? [];

export const detectQuestionLanguage = (
  question: string
): QuestionLanguage | null => {
  if (!question.trim()) return null;
  const text = withoutQuotedWords(question);
  const scriptCandidates = dominantScript(text);
  if (scriptCandidates) {
    const candidates = narrowedByLetters(scriptCandidates, text);
    const picked = pickCandidate(text, candidates);
    if (picked) return named(picked);
    const fallback = fallbackWithinScript(candidates);
    return fallback ? named({ code: fallback, evidence: 0 }) : null;
  }
  const latin = pickCandidate(text, LATIN_CANDIDATES);
  return latin ? named(latin) : null;
};

const LATIN_CODES = new Set(LATIN_CANDIDATES);

const isLatinScript = (question: string): boolean =>
  question.trim() !== '' && dominantScript(question) === null;

export const detectThreadLanguage = (
  userMessages: string[]
): QuestionLanguage | null => {
  const latest = userMessages.at(-1) ?? '';
  const detectedLatest = detectQuestionLanguage(latest);
  if (detectedLatest) return detectedLatest;
  for (let i = userMessages.length - 2; i >= 0; i--) {
    const detected = detectQuestionLanguage(userMessages[i] ?? '');
    if (!detected) continue;
    if (isLatinScript(latest) && !LATIN_CODES.has(detected.code)) return null;
    return detected;
  }
  return null;
};

export const REQUESTED_LANGUAGE: QuestionLanguage = {
  code: 'requested',
  name: 'the language the user asks for',
};

export const isRequestedLanguage = (
  language: QuestionLanguage | null | undefined
): boolean => language?.code === REQUESTED_LANGUAGE.code;

const TRANSLATION_WORD_STARTS = [
  'translat',
  'przetłumacz',
  'przetlumacz',
  'tłumaczeni',
  'tlumaczeni',
  'übersetz',
  'ubersetz',
  'vertaal',
  'tradu',
  'tradú',
  'přelož',
  'preloz',
  'çevir',
  'terjemah',
  'dịch sang',
  'bản dịch',
  'phiên dịch',
  'перевед',
  'перевест',
  'перевод',
  'перекла',
  'μετάφρασ',
  'μετέφρασ',
];

const TRANSLATION_WORDS_WITHOUT_SPACING = [
  'अनुवाद',
  'অনুবাদ',
  'ترجم',
  'תרגם',
  'תרגו',
  'แปลเป็น',
  'ช่วยแปล',
  '翻译',
  '翻譯',
  '翻訳',
  '訳して',
  '번역',
];

const WORD_START = '(?<![\\p{L}\\p{M}\\p{N}])';
const WORD_END = '(?![\\p{L}\\p{M}\\p{N}])';

const escapeForPattern = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const TRANSLATION_WORD = new RegExp(
  `${WORD_START}(?:${TRANSLATION_WORD_STARTS.map(escapeForPattern).join('|')})`,
  'u'
);

const LANGUAGE_NAMES = Object.values(NAMES)
  .map((name) => name.toLowerCase())
  .join('|');

const WORDS_THAT_MAY_FOLLOW_A_LANGUAGE_NAME = [
  'please',
  'for',
  'to',
  'so',
  'and',
  'with',
  'too',
  'instead',
  'only',
  'but',
  'because',
  'from',
];

const NOT_NAMING_A_NOUN = `(?=\\s*(?:$|[^\\p{L}\\p{M}\\p{N}\\s])|\\s+(?:${WORDS_THAT_MAY_FOLLOW_A_LANGUAGE_NAME.join('|')})${WORD_END})`;

const NAMED_ANSWER_LANGUAGE = [
  new RegExp(
    `${WORD_START}(?:in|into)\\s+(?:${LANGUAGE_NAMES})${WORD_END}${NOT_NAMING_A_NOUN}`,
    'u'
  ),
  new RegExp(`${WORD_START}po\\s+\\p{L}+(?:sku|cku)${WORD_END}`, 'u'),
  new RegExp(`${WORD_START}auf\\s+\\p{L}+isch${WORD_END}`, 'u'),
];

export const asksForAnotherLanguage = (message: string): boolean => {
  const text = message.normalize('NFC').toLowerCase();
  return (
    TRANSLATION_WORD.test(text) ||
    TRANSLATION_WORDS_WITHOUT_SPACING.some((word) => text.includes(word)) ||
    NAMED_ANSWER_LANGUAGE.some((pattern) => pattern.test(text))
  );
};
