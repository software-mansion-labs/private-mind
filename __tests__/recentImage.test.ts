import {
  CLIPBOARD_IMAGE_ID,
  CLIPBOARD_SNOOZE_MS,
  forgetTurnedDownRecentImages,
  isFresh,
  RECENT_IMAGE_WINDOW_MS,
  recentImageLabel,
  turnDownRecentImage,
  wasTurnedDown,
  type RecentImage,
} from '../utils/recentImage';

const NOW = 1_800_000_000_000;

const screenshot = (changes: Partial<RecentImage> = {}): RecentImage => ({
  kind: 'screenshot',
  id: 'asset-1',
  uri: 'ph://asset-1',
  freshSince: NOW - 20_000,
  ...changes,
});

const copied: RecentImage = {
  kind: 'clipboard',
  id: CLIPBOARD_IMAGE_ID,
  uri: null,
  freshSince: NOW,
};

describe('recent image suggestion rules', () => {
  beforeEach(forgetTurnedDownRecentImages);

  it('offers an image taken seconds ago', () => {
    expect(isFresh(screenshot(), NOW)).toBe(true);
  });

  it('stops offering an image once the window has passed', () => {
    const old = screenshot({ freshSince: NOW - RECENT_IMAGE_WINDOW_MS });
    expect(isFresh(old, NOW)).toBe(false);
  });

  it('never brings back a library image the user turned down', () => {
    turnDownRecentImage(screenshot(), NOW);
    expect(wasTurnedDown(screenshot(), NOW + CLIPBOARD_SNOOZE_MS * 10)).toBe(
      true
    );
    expect(wasTurnedDown(screenshot({ id: 'asset-2' }), NOW)).toBe(false);
  });

  it('snoozes the clipboard offer instead of silencing it for good', () => {
    turnDownRecentImage(copied, NOW);
    expect(wasTurnedDown(copied, NOW + CLIPBOARD_SNOOZE_MS - 1)).toBe(true);
    expect(wasTurnedDown(copied, NOW + CLIPBOARD_SNOOZE_MS)).toBe(false);
  });

  it('names what a tap will attach', () => {
    expect(recentImageLabel('screenshot')).toBe('Attach last screenshot');
    expect(recentImageLabel('photo')).toBe('Attach last photo');
    expect(recentImageLabel('clipboard')).toBe('Paste copied image');
  });
});
