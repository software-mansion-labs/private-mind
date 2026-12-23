import { Keyboard } from 'react-native';
import { keyboardOnScreen } from '../utils/keyboardOnScreen';

const metricsOfHeight = (height: number) => ({
  screenX: 273,
  screenY: 466,
  width: 662,
  height,
});

describe('keyboardOnScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is true for a keyboard that takes up space', () => {
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(metricsOfHeight(320));
    expect(keyboardOnScreen()).toBe(true);
  });

  it('ignores the zero-height keyboard reported when an iPhone Duo unfolds', () => {
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(metricsOfHeight(0));
    expect(keyboardOnScreen()).toBe(false);
  });

  it('is false when no keyboard was reported', () => {
    jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined);
    expect(keyboardOnScreen()).toBe(false);
  });
});
