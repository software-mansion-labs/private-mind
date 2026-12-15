import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { glyphPath } from '../utils/svgGlyph';

const Icon = () => (
  <Svg viewBox="0 0 4 4">
    <Path d="M0 0L4 4" fill="#000" />
  </Svg>
);

const EmptyIcon = () => <View />;

describe('taking the path out of an svg asset', () => {
  it('returns the asset path painted with the requested fill', () => {
    const glyph = glyphPath(Icon, '#3D61D6');
    expect(glyph?.props.d).toBe('M0 0L4 4');
    expect(glyph?.props.fill).toBe('#3D61D6');
  });

  it('returns nothing when the asset draws no path', () => {
    expect(glyphPath(EmptyIcon, '#3D61D6')).toBeNull();
  });
});
