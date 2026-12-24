import { useEffect } from 'react';
import type { Model } from '../../database/modelRepository';
import { warmUpBiggerModel } from '../../utils/biggerModelReach';
import { documentReaderOfferedTo } from './biggerModelOfferedTo';

export const useDocumentReaderWarmUp = (
  model: Model | null | undefined,
  hasDocuments: boolean
) => {
  useEffect(() => {
    if (!hasDocuments) return;
    const reader = documentReaderOfferedTo(model);
    if (reader) void warmUpBiggerModel(reader);
  }, [hasDocuments, model]);
};
