import type { AgentPage } from './agentPage';

const BOT_WALL_LINK = /utm_source=challenge|challenges\.cloudflare\.com/i;
const BOT_WALL_TEXT = new RegExp(
  [
    'just a moment',
    'checking your browser',
    'verify(?:ing)? (?:that )?you are (?:a )?human',
    "verify you're human",
    'are you a robot',
    'performing security verification',
    'protect(?:s|ed)? (?:itself )?(?:against|from) malicious bots',
    'unusual traffic',
    'enable javascript and cookies to continue',
    'przeprowadzanie weryfikacji zabezpieczeń',
    'chroniona przed złośliwymi botami',
    'sicherheitsüberprüfung',
    'überprüfen,? ob sie ein mensch sind',
    'vérification de sécurité',
    'verificación de seguridad',
  ].join('|'),
  'iu'
);
const BOT_WALL_MAX_TEXT_CHARS = 1500;

export const isBotWall = (page: Pick<AgentPage, 'text' | 'title' | 'links'>) =>
  page.links.some((link) => BOT_WALL_LINK.test(link.url)) ||
  (page.text.length < BOT_WALL_MAX_TEXT_CHARS &&
    BOT_WALL_TEXT.test(`${page.title}\n${page.text}`));
