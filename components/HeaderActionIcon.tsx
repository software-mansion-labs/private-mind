import React from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import type { SvgProps } from 'react-native-svg';
import { useDimmedStyle } from '../hooks/useDimmedStyle';

interface Props {
  icon: React.FC<SvgProps>;
  width: number;
  height: number;
  color: string;
  dimmed: boolean;
  style?: StyleProp<ViewStyle>;
}

const HeaderActionIcon = ({
  icon: Icon,
  width,
  height,
  color,
  dimmed,
  style,
}: Props) => {
  const animatedStyle = useDimmedStyle(dimmed);

  return (
    <Animated.View style={[style, animatedStyle]}>
      <Icon width={width} height={height} color={color} />
    </Animated.View>
  );
};

export default HeaderActionIcon;
