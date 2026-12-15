import {
  milestoneDetail,
  milestoneOffersRating,
} from '../utils/milestoneActions';

describe('what the milestone sheet offers on each platform', () => {
  it('leaves the rating button out on iOS, where App Review rejects a custom review prompt', () => {
    expect(milestoneOffersRating('ios')).toBe(false);
    expect(milestoneDetail('ios')).not.toMatch(/rating/i);
  });

  it('keeps the rating button on Android, where it opens the Play Store listing', () => {
    expect(milestoneOffersRating('android')).toBe(true);
    expect(milestoneDetail('android')).toMatch(/rating/i);
  });
});
