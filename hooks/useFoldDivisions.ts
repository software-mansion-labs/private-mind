import { useMemo } from 'react';
import { useReservedRegions } from 'react-native-reserved-regions';

export function useFoldDivisions() {
  const regions = useReservedRegions();
  return useMemo(
    () =>
      regions
        .filter((region) => region.kind === 'division')
        .map((region) => region.frame),
    [regions]
  );
}
