export const MILESTONE_SHARE_LABEL = 'Share my Private Mind';
export const MILESTONE_RATE_LABEL = 'Rate Private Mind';
export const MILESTONE_NOT_NOW_LABEL = 'Not now';

export const milestoneHeadlineCopy = (
  deviceName: string | null,
  pages: string
): string =>
  `Congratulations! ${deviceName ? `Your ${deviceName}` : 'Your phone'} has written ${pages} A4 pages`;

const milestoneProgressCopy = (tokens: string, pages: string): string =>
  `That's ${tokens} tokens generated so far, about ${pages} A4 pages of text, all written on this phone with nothing sent to an AI cloud.`;

export const milestoneDetailCopy = (
  tokens: string,
  pages: string,
  offersRating: boolean
): string =>
  `${milestoneProgressCopy(tokens, pages)} Help us grow: ${
    offersRating
      ? 'share your Private Mind or rate the app'
      : 'share your Private Mind'
  } so others can find a private AI.`;
