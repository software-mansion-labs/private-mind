import {
  milestoneDetail,
  milestoneOffersRating,
} from '../utils/milestoneActions';

describe('what the milestone sheet offers on each platform', () => {
  it('leaves the rating button out on iOS, where App Review rejects a custom review prompt', () => {
    expect(milestoneOffersRating('ios')).toBe(false);
    expect(milestoneDetail('ios', 6500)).not.toMatch(/rate the app/i);
  });

  it('keeps the rating button on Android, where it opens the Play Store listing', () => {
    expect(milestoneOffersRating('android')).toBe(true);
    expect(milestoneDetail('android', 6500)).toMatch(/rate the app/i);
  });
});

describe('what the milestone sheet says about the pages written', () => {
  it('shows the tokens generated so far and the A4 pages they make', () => {
    expect(milestoneDetail('ios', 71_500)).toBe(
      "That's 71,500 tokens generated so far, about 110 A4 pages of text, all written on this phone with nothing sent to an AI cloud. Help us grow: share your Private Mind so others can find a private AI."
    );
  });
});
