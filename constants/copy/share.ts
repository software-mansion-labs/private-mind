import { formatPages } from '../../utils/usageStats';

export const SETTINGS_ROW_LABEL = 'Share my Private Mind';
export const SCREEN_TITLE = 'My Private Mind';
export const SHARE_BUTTON_LABEL = 'Share';
export const POST_ON_X_LABEL = 'Post on X';
export const SHARE_ON_LINKEDIN_LABEL = 'Share on LinkedIn';
export const SHARE_FAILED_TOAST = 'Could not share the card';
export const PRIVACY_NOTE =
  'These numbers are counted on this phone and never leave it. Sharing sends only this picture and a link to the app.';
export const EMPTY_NOTE =
  'Nothing written yet. Chat a little and your phone will start filling pages.';

export const SHARE_DIALOG_TITLE = 'Share my Private Mind';
export const SHARE_TEXT_COPIED = 'Text copied — paste it into your message';
export const LINKEDIN_TEXT_COPIED = 'Text copied — paste it into your post';

export const CARD_APP_NAME = 'Private Mind';
export const CARD_BADGE = '100% on-device AI';
export const CARD_TOKENS_LABEL = 'tokens';
export const CARD_WORDS_LABEL = 'words';
export const CARD_MOST_USED_MODEL_LABEL = 'most used model';
export const CARD_BEST_SPEED_LABEL = 'best speed';
export const CARD_PRIVACY_TITLE = '0 bytes sent to an AI cloud';
export const CARD_PRIVACY_DETAIL = 'Every answer was written on my phone.';

export const ownerPhrase = (deviceName: string | null): string =>
  deviceName ? `My ${deviceName}` : 'My phone';

export const cardOwnerVerb = (approximate: boolean): string =>
  approximate ? 'has written about' : 'has written';

export const cardOwnerLine = (
  deviceName: string | null,
  approximate: boolean
): string => `${ownerPhrase(deviceName)} ${cardOwnerVerb(approximate)}`;

export const pagesUnit = (pages: number): string =>
  pages === 1 ? 'A4 page' : 'A4 pages';

export const pagesLabel = (pages: number): string =>
  `${formatPages(pages)} ${pagesUnit(pages)}`;

export const approximately = (text: string, approximate: boolean): string =>
  approximate ? `about ${text}` : text;

export const pagesWritten = (pages: number, approximate: boolean): string =>
  approximately(pagesLabel(pages), approximate);

export const tokensPerSecond = (value: number): string =>
  `${Math.round(value)} tok/s`;

export const cardAccessibilityLabel = (card: {
  owner: string;
  pages: string;
  pagesUnit: string;
  tokens: string;
  words: string;
}): string =>
  `${card.owner} ${card.pages} ${card.pagesUnit}. ${card.tokens} tokens, ${card.words} words. 0 bytes sent to an AI cloud.`;

export const usageShareMessage = (
  deviceName: string | null,
  pages: string,
  appStoreUrl: string,
  googlePlayUrl: string
): string =>
  [
    `${ownerPhrase(
      deviceName
    )} has written ${pages} with Private Mind, and 0 bytes went to an AI cloud. The AI runs entirely on the phone.`,
    '',
    `App Store: ${appStoreUrl}`,
    `Google Play: ${googlePlayUrl}`,
  ].join('\n');

export const xHeadline = (deviceName: string | null, pages: string): string =>
  `${ownerPhrase(deviceName)} has written ${pages} with Private Mind.`;

export const xPostFull = (
  headline: string,
  makerAccount: string,
  hashtags: string
): string =>
  `${headline} The AI runs entirely on the phone: 0 bytes sent to an AI cloud. By ${makerAccount} ${hashtags}`;

export const xPostShort = (
  headline: string,
  makerAccount: string,
  hashtags: string
): string => `${headline} By ${makerAccount} ${hashtags}`;

export const linkedInPost = (post: {
  deviceName: string | null;
  pages: string;
  words: string;
  chats: string;
  makerPage: string;
  hashtags: string;
  siteUrl: string;
}): string =>
  [
    `${ownerPhrase(post.deviceName)} has written ${
      post.pages
    } of AI answers with Private Mind: ${post.words} words across ${
      post.chats
    } chats, and not a single byte of it went to an AI cloud.`,
    '',
    `Private Mind runs language models entirely on the phone. No account, no server, and it keeps working offline, so what you ask stays with you. It is free and open source, built by ${post.makerPage}.`,
    '',
    post.hashtags,
    post.siteUrl,
  ].join('\n');
