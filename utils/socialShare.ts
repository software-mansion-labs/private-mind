import { Linking, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import RNShare, { Social } from 'react-native-share';
import { SHARE_IMAGE_MIME_TYPE } from '../constants/share-card';
import {
  LINKEDIN_TEXT_COPIED,
  approximately,
  linkedInPost,
  pagesWritten,
  xHeadline,
  xPostFull,
  xPostShort,
} from '../constants/copy/share';
import { APP_SITE_URL } from '../constants/store-links';
import {
  LINKEDIN_HASHTAGS,
  LINKEDIN_MAKER_PAGE,
  SOCIAL_APP_PACKAGES,
  X_HASHTAGS,
  X_LINK_LENGTH,
  X_MAKER_ACCOUNT,
  X_POST_LIMIT,
  type SocialNetwork,
} from '../constants/social-share';
import { writeShareCardImage } from './shareUsageCard';
import { type UsageSummary, formatCount } from './usageStats';

const pagesPhrase = (summary: UsageSummary): string =>
  pagesWritten(summary.pages, summary.approximate);

export const xPostLength = (text: string): number =>
  [...text].length + 1 + X_LINK_LENGTH;

export const xPostText = (
  summary: UsageSummary,
  deviceName: string | null
): string => {
  const headline = xHeadline(deviceName, pagesPhrase(summary));
  const full = xPostFull(headline, X_MAKER_ACCOUNT, X_HASHTAGS);
  if (xPostLength(full) <= X_POST_LIMIT) return full;
  return xPostShort(headline, X_MAKER_ACCOUNT, X_HASHTAGS);
};

export const linkedInPostText = (
  summary: UsageSummary,
  deviceName: string | null
): string =>
  linkedInPost({
    deviceName,
    pages: pagesPhrase(summary),
    words: approximately(formatCount(summary.words), summary.approximate),
    chats: formatCount(summary.chats),
    makerPage: LINKEDIN_MAKER_PAGE,
    hashtags: LINKEDIN_HASHTAGS,
    siteUrl: APP_SITE_URL,
  });

export const xIntentUrl = (text: string, url: string = APP_SITE_URL): string =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;

export const linkedInShareUrl = (url: string = APP_SITE_URL): string =>
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

const SOCIAL_TARGETS: Record<SocialNetwork, Social.Twitter | Social.Linkedin> =
  {
    x: Social.Twitter,
    linkedin: Social.Linkedin,
  };

const isInstalled = async (packageName: string): Promise<boolean> => {
  try {
    const result = await RNShare.isPackageInstalled(packageName);
    return result.isInstalled;
  } catch {
    return false;
  }
};

const canPostToApp = async (network: SocialNetwork): Promise<boolean> =>
  Platform.OS === 'android' && isInstalled(SOCIAL_APP_PACKAGES[network]);

const postToApp = async (
  network: SocialNetwork,
  text: string,
  renderCard: () => Promise<string>
) => {
  const imageUri = writeShareCardImage(await renderCard());
  await RNShare.shareSingle({
    social: SOCIAL_TARGETS[network],
    url: imageUri,
    message: text,
    type: SHARE_IMAGE_MIME_TYPE,
  });
};

const postOnX = async (
  summary: UsageSummary,
  deviceName: string | null,
  renderCard: () => Promise<string>
) => {
  const text = xPostText(summary, deviceName);
  if (await canPostToApp('x')) {
    await postToApp('x', `${text} ${APP_SITE_URL}`, renderCard);
    return;
  }
  await Linking.openURL(xIntentUrl(text));
};

const shareOnLinkedIn = async (
  summary: UsageSummary,
  deviceName: string | null,
  renderCard: () => Promise<string>
) => {
  const text = linkedInPostText(summary, deviceName);
  await Clipboard.setStringAsync(text);
  Toast.show({ type: 'defaultToast', text1: LINKEDIN_TEXT_COPIED });
  if (await canPostToApp('linkedin')) {
    await postToApp('linkedin', text, renderCard);
    return;
  }
  await Linking.openURL(linkedInShareUrl());
};

const POSTERS: Record<
  SocialNetwork,
  (
    summary: UsageSummary,
    deviceName: string | null,
    renderCard: () => Promise<string>
  ) => Promise<void>
> = {
  x: postOnX,
  linkedin: shareOnLinkedIn,
};

export const postToNetwork = (
  network: SocialNetwork,
  summary: UsageSummary,
  deviceName: string | null,
  renderCard: () => Promise<string>
): Promise<void> => POSTERS[network](summary, deviceName, renderCard);
