import {
  Children,
  cloneElement,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { type PathProps, type SvgProps } from 'react-native-svg';

type Glyph = ReactElement<PathProps>;

const isGlyph = (node: ReactNode): node is Glyph => isValidElement(node);

export const glyphPath = (
  Icon: ComponentType<SvgProps>,
  fill: string
): Glyph | null => {
  const root = (Icon as (props: SvgProps) => ReactElement<SvgProps>)({});
  const glyph = Children.toArray(root.props.children).find(isGlyph);
  return glyph ? cloneElement(glyph, { fill }) : null;
};
