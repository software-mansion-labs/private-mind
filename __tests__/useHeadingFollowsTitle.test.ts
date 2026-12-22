import { act, renderHook } from '@testing-library/react-native';
import {
  forgetSettledHeadingOffsets,
  useHeadingFollowsTitle,
} from '../hooks/useHeadingFollowsTitle';

interface Pane {
  contentCentre: number;
  paneCentre: number;
  layout: string;
}

const FOLD_INSET = 20;
const FLAT: Pane = { contentCentre: 593, paneCentre: 593, layout: 'flat' };
const HALF_OPEN: Pane = {
  contentCentre: 681,
  paneCentre: 681 - FOLD_INSET / 2,
  layout: 'half-open',
};
const TITLE_WHEN_FLAT = 603;
const TITLE_WHEN_HALF_OPEN = 681;

const renderHeading = (pane: Pane = FLAT) =>
  renderHook((current: Pane) => useHeadingFollowsTitle(current), {
    initialProps: pane,
  });

describe('useHeadingFollowsTitle', () => {
  beforeEach(forgetSettledHeadingOffsets);

  it('moves the heading under the title once the title has settled', () => {
    const { result } = renderHeading();

    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_FLAT));

    expect(result.current.headingOffset).toBe(10);
  });

  it('does not aim at where the title sat in the old layout when the pane moves', () => {
    const { result, rerender } = renderHeading();
    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_FLAT));

    rerender(HALF_OPEN);

    expect(Math.abs(result.current.headingOffset)).toBeLessThan(
      Math.abs(TITLE_WHEN_FLAT - HALF_OPEN.contentCentre)
    );
  });

  it('expects the title of a layout not seen yet where the fold inset leaves it, before it is measured there', () => {
    const { result, rerender } = renderHeading();
    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_FLAT));

    rerender(HALF_OPEN);

    expect(result.current.headingOffset).toBe(
      TITLE_WHEN_HALF_OPEN - HALF_OPEN.contentCentre
    );
  });

  it('has the offset of a layout it settled in before from the first frame back in it', () => {
    const { result, rerender } = renderHeading();
    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_FLAT));
    rerender(HALF_OPEN);
    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_HALF_OPEN));

    rerender(FLAT);

    expect(result.current.headingOffset).toBe(10);
  });

  it('starts a new screen with the offset another screen settled on in the same layout', () => {
    const first = renderHeading();
    act(() => first.result.current.onTitleCentreSettled(TITLE_WHEN_FLAT));

    const second = renderHeading();

    expect(second.result.current.headingOffset).toBe(10);
  });

  it('keeps the heading still when the title is measured a point away', () => {
    const { result } = renderHeading();
    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_FLAT));

    act(() => result.current.onTitleCentreSettled(TITLE_WHEN_FLAT + 1));

    expect(result.current.headingOffset).toBe(10);
  });
});
