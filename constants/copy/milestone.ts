export const MILESTONE_DETAIL =
  'Every word was written on this phone, with nothing sent to an AI cloud. Sharing it or leaving a rating helps others find a private AI.';
export const MILESTONE_DETAIL_SHARE_ONLY =
  'Every word was written on this phone, with nothing sent to an AI cloud. Sharing it helps others find a private AI.';
export const MILESTONE_SHARE_LABEL = 'Share my Private Mind';
export const MILESTONE_RATE_LABEL = 'Rate Private Mind';
export const MILESTONE_NOT_NOW_LABEL = 'Not now';

export const milestoneHeadlineCopy = (
  deviceName: string | null,
  pages: string
): string =>
  `${deviceName ? `Your ${deviceName}` : 'Your phone'} has written ${pages} A4 pages`;
