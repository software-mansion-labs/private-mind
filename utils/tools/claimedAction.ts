const CLAIMS_IN_FIRST_PERSON =
  /\bi(?:'ve| have)? (?:set|removed|deleted|cancell?ed|sent|moved|added|changed|created|scheduled|started)\b|(?:ustawił(?:em|am)|usunąłem|usunęłam|skasował(?:em|am)|wysłał(?:em|am)|przesunąłem|przesunęłam|przestawił(?:em|am)|dodał(?:em|am)|zmienił(?:em|am)|wyłączył(?:em|am)|włączył(?:em|am))|(?:^|[\s.!])ustawiam (?:alarm|budzik|przypomnienie|minutnik)/iu;

const SAYS_IT_WAS_DONE =
  /\b(?:has|have) been (?:set|removed|deleted|cancell?ed|sent|moved|added|changed|created|scheduled|started|turned (?:on|off))\b|(?:usunął|przesunął)(?![\p{L}])|został[aoy]? (?:ustawion|usunięt|skasowan|wysłan|przesunięt|przestawion|dodan|zmienion|anulowan|wyłączon|włączon)/iu;

const OPENS_WITH_WHAT_WAS_DONE =
  /^[\s\p{P}]*(?:has been|have been|został[aoy]?|usunął|przesunął)(?![\p{L}])/iu;

const NAMES_SOMETHING_ON_THE_PHONE =
  /(?<![\p{L}])(?:alarm|reminder|timer|message|sms|text|e-?mail|event|meeting|appointment|contact|calendar|call|budzik|przypomnieni|minutnik|wiadomoś|mail|wydarzeni|spotkani|kontakt|kalendarz|połączeni)/iu;

const NAMES_A_CLOCK_TIME = /\b\d{1,2}[:.]\d{2}\b/u;

const POINTS_AT_THE_REQUEST = /(?<![\p{L}])(?:it|this|that)(?![\p{L}])/iu;

const SENTENCE_BREAK = /(?<=[!?\n])|(?<=\.)(?=\s|$)/u;

const SAYS_IT_WAS_NOT_DONE =
  /\bnie (?:ustawił|usunął|usunęł|wysłał|dodał|zmienił|przesunął|przesunęł)|\b(?:not|never) (?:set|removed|sent|added|done)\b|\bdid(?:n't| not)\b/iu;

const saysThePhoneWasChanged = (sentence: string): boolean =>
  SAYS_IT_WAS_DONE.test(sentence) &&
  (OPENS_WITH_WHAT_WAS_DONE.test(sentence) ||
    NAMES_SOMETHING_ON_THE_PHONE.test(sentence) ||
    NAMES_A_CLOCK_TIME.test(sentence) ||
    POINTS_AT_THE_REQUEST.test(sentence));

export const claimsAnActionRan = (text: string): boolean =>
  !SAYS_IT_WAS_NOT_DONE.test(text) &&
  (CLAIMS_IN_FIRST_PERSON.test(text) ||
    text.split(SENTENCE_BREAK).some(saysThePhoneWasChanged));
