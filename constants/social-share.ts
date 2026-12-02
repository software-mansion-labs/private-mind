export type SocialNetwork = 'x' | 'linkedin';

export const SOCIAL_APP_PACKAGES: Record<SocialNetwork, string> = {
  x: 'com.twitter.android',
  linkedin: 'com.linkedin.android',
};

export const X_POST_LIMIT = 280;
export const X_LINK_LENGTH = 23;
export const X_HASHTAGS = '#OnDeviceAI #PrivateMind';
export const X_MAKER_ACCOUNT = '@swmansion_ai';
export const LINKEDIN_MAKER_PAGE = 'Software Mansion AI Labs';
export const LINKEDIN_HASHTAGS = '#OnDeviceAI #Privacy #PrivateMind';
export const LINKEDIN_TEXT_COPIED = 'Text copied — paste it into your post';
