import { useState } from 'react';
import { headingOffsetToTitle } from '../components/safe-area/insets';
import { useStableCallback } from './useStableCallback';

interface Pane {
  contentCentre: number;
  paneCentre: number;
  layout: string;
}

const TITLE_MEASUREMENT_NOISE = 1;

const offsetSettledIn = new Map<string, number>();
let titleFromPaneCentre: number | null = null;

export const forgetSettledHeadingOffsets = () => {
  offsetSettledIn.clear();
  titleFromPaneCentre = null;
};

const offsetExpectedIn = ({ contentCentre, paneCentre }: Pane) =>
  titleFromPaneCentre === null
    ? 0
    : headingOffsetToTitle(paneCentre + titleFromPaneCentre, contentCentre);

export function useHeadingFollowsTitle(pane: Pane) {
  const [, setSettledCount] = useState(0);

  const onTitleCentreSettled = useStableCallback((titleCentre: number) => {
    const offset = headingOffsetToTitle(titleCentre, pane.contentCentre);
    titleFromPaneCentre = titleCentre - pane.paneCentre;
    const known = offsetSettledIn.get(pane.layout);
    const alreadyKnown =
      known !== undefined &&
      Math.abs(known - offset) <= TITLE_MEASUREMENT_NOISE;
    if (alreadyKnown) return;
    offsetSettledIn.set(pane.layout, offset);
    setSettledCount((count) => count + 1);
  });

  return {
    headingOffset: offsetSettledIn.get(pane.layout) ?? offsetExpectedIn(pane),
    onTitleCentreSettled,
  };
}
