import { milestoneDetailCopy } from '../constants/copy/milestone';
import { formatCount, formatPages, tokensToPages } from './usageStats';

export const milestoneOffersRating = (os: string): boolean => os !== 'ios';

export const milestoneDetail = (os: string, tokens: number): string =>
  milestoneDetailCopy(
    formatCount(tokens),
    formatPages(tokensToPages(tokens)),
    milestoneOffersRating(os)
  );
