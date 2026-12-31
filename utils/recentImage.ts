export const RECENT_IMAGE_WINDOW_MS = 3 * 60 * 1000;
export const CLIPBOARD_SNOOZE_MS = 10 * 60 * 1000;
export const CLIPBOARD_IMAGE_ID = 'clipboard';

export type RecentImageKind = 'screenshot' | 'photo' | 'clipboard';

export interface RecentImage {
  kind: RecentImageKind;
  id: string;
  uri: string | null;
  freshSince: number;
}

export const freshFor = (image: RecentImage, now: number): number =>
  image.freshSince + RECENT_IMAGE_WINDOW_MS - now;

export const isFresh = (image: RecentImage, now: number): boolean =>
  freshFor(image, now) > 0;

const LABELS: Record<RecentImageKind, string> = {
  screenshot: 'Attach last screenshot',
  photo: 'Attach last photo',
  clipboard: 'Paste copied image',
};

export const recentImageLabel = (kind: RecentImageKind): string => LABELS[kind];

const turnedDown = new Set<string>();
let clipboardSnoozedUntil = 0;

export const turnDownRecentImage = (image: RecentImage, now: number): void => {
  if (image.kind === 'clipboard') {
    clipboardSnoozedUntil = now + CLIPBOARD_SNOOZE_MS;
    return;
  }
  turnedDown.add(image.id);
};

export const wasTurnedDown = (image: RecentImage, now: number): boolean =>
  image.kind === 'clipboard'
    ? now < clipboardSnoozedUntil
    : turnedDown.has(image.id);

export const forgetTurnedDownRecentImages = (): void => {
  turnedDown.clear();
  clipboardSnoozedUntil = 0;
};
