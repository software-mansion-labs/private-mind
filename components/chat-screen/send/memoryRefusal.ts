import { hasHeadroomFor } from '../../../utils/memoryHeadroom';
import type { SendRefusal } from './sendRefusal';

export interface TurnMemoryNeeds {
  hasImage: boolean;
  usesDocuments: boolean;
  usesWebSearch: boolean;
}

export const memoryRefusalForTurn = ({
  hasImage,
  usesDocuments,
  usesWebSearch,
}: TurnMemoryNeeds): SendRefusal | null => {
  if (hasImage && !hasHeadroomFor('image')) return 'no-memory-for-image';
  if (usesDocuments && !hasHeadroomFor('documents')) {
    return 'no-memory-for-documents';
  }
  if (usesWebSearch && !hasHeadroomFor('webSearch')) {
    return 'no-memory-for-web-search';
  }
  return null;
};
