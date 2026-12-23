const CLAIMS_IN_ENGLISH =
  /\b(?:has|have) been (?:set|removed|deleted|cancell?ed|sent|moved|added|changed|created|scheduled|started|turned (?:on|off))\b|\bi(?:'ve| have)? (?:set|removed|deleted|cancell?ed|sent|moved|added|changed|created|scheduled|started)\b/iu;

const CLAIMS_IN_POLISH =
  /(?:ustawił(?:em|am)|usunął(?:em)?|usunęłam|skasował(?:em|am)|wysłał(?:em|am)|przesunął(?:em)?|przesunęłam|przestawił(?:em|am)|dodał(?:em|am)|zmienił(?:em|am)|wyłączył(?:em|am)|włączył(?:em|am))|został[aoy]? (?:ustawion|usunięt|skasowan|wysłan|przesunięt|przestawion|dodan|zmienion|anulowan|wyłączon|włączon)|(?:^|[\s.!])ustawiam (?:alarm|budzik|przypomnienie|minutnik)/iu;

const SAYS_IT_WAS_NOT_DONE =
  /\bnie (?:ustawił|usunął|usunęł|wysłał|dodał|zmienił|przesunął|przesunęł)|\b(?:not|never) (?:set|removed|sent|added|done)\b|\bdid(?:n't| not)\b/iu;

export const claimsAnActionRan = (text: string): boolean =>
  !SAYS_IT_WAS_NOT_DONE.test(text) &&
  (CLAIMS_IN_ENGLISH.test(text) || CLAIMS_IN_POLISH.test(text));
