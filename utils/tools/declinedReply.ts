import { detectQuestionLanguage } from '../questionLanguage';

const DECLINED_REPLY: Record<string, string> = {
  en: 'Cancelled. Nothing was done.',
  pl: 'Anulowano. Nic nie zostało zrobione.',
  de: 'Abgebrochen. Es wurde nichts ausgeführt.',
  es: 'Cancelado. No se hizo nada.',
  fr: 'Annulé. Rien n’a été fait.',
  hi: 'रद्द कर दिया गया। कुछ नहीं किया गया।',
};

export const declinedReplyFor = (question: string): string | undefined =>
  DECLINED_REPLY[detectQuestionLanguage(question)?.code ?? ''];
