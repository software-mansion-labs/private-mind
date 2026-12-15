import {
  MILESTONE_DETAIL,
  MILESTONE_DETAIL_SHARE_ONLY,
} from '../constants/copy/milestone';

export const milestoneOffersRating = (os: string): boolean => os !== 'ios';

export const milestoneDetail = (os: string): string =>
  milestoneOffersRating(os) ? MILESTONE_DETAIL : MILESTONE_DETAIL_SHARE_ONLY;
