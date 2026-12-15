import React from 'react';
import { StyleSheet } from 'react-native';
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import ActivityAnimation from '../activity/ActivityAnimation';
import PauseIcon from '../../../assets/icons/player_pause.svg';
import PlayIcon from '../../../assets/icons/player_play.svg';
import ReplayIcon from '../../../assets/icons/replay.svg';
import { PILL_CROSSFADE_MS, type MainAction } from './pillPhases';

const PLAY_ICON_SIZE = 20;
const PREPARING_ANIMATION_SIZE = 20;

const ACTION_ICONS = {
  pause: PauseIcon,
  play: PlayIcon,
  replay: ReplayIcon,
};

interface Props {
  action: MainAction;
}

export default function PillActionIcon({ action }: Props) {
  const { styles } = useThemedStyles(createStyles);

  const renderGlyph = () => {
    if (action === 'spinner') {
      return (
        <ActivityAnimation
          kind="build"
          size={PREPARING_ANIMATION_SIZE}
          testID="read-aloud-control-preparing"
        />
      );
    }
    const Icon = ACTION_ICONS[action];
    return (
      <Icon
        width={PLAY_ICON_SIZE}
        height={PLAY_ICON_SIZE}
        style={styles.icon}
      />
    );
  };

  return (
    <Reanimated.View
      key={action}
      entering={FadeIn.duration(PILL_CROSSFADE_MS)}
      exiting={FadeOut.duration(PILL_CROSSFADE_MS)}
      style={styles.layer}
    >
      {renderGlyph()}
    </Reanimated.View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    layer: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'center',
      alignItems: 'center',
    },
    icon: {
      color: theme.text.primary,
    },
  });
