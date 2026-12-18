import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CircleButton from '../CircleButton';
import { Glass } from '../Glass';
import CloseIcon from '../../assets/icons/close.svg';
import PauseIcon from '../../assets/icons/player_pause.svg';
import { bottomBarPadding, space } from '../../constants/design-system';
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import { isDarkTheme, type Theme } from '../../styles/colors';
import { fontSizes, lineHeights } from '../../styles/fontStyles';
import { dimmedOpacity } from '../../styles/pressable';
import { LIVE_CHUNK_SECONDS } from '../../utils/live-mode/audioSource';
import { listenToLiveAudio } from '../../utils/live-mode/liveAudioTap';
import type { LivePhase } from '../../utils/live-mode/liveSession';
import { LIVE_SAMPLE_RATE_HZ } from '../../utils/live-mode/utteranceBuffer';
import VoiceDome, {
  type VoiceDomeHandle,
  type VoiceDomePhase,
} from '../swarm/VoiceDome';
import {
  VOICE_DOME_PALETTE,
  VOICE_DOME_PALETTE_ON_LIGHT,
} from '../swarm/voiceDomeShader';
import { COMPOSER_CARD_RADIUS } from './attachments/constants';
import {
  LOADING_BORDER_ON_DARK,
  LOADING_BORDER_ON_LIGHT,
} from './ChatSpeechInput';
import { composerControlColors } from './composerControl';
import LoadingBorder from './LoadingBorder';

const DOME_HEIGHT = 80;
const DOME_MAX_RISE = 28;
const HEARD_VISIBLE_LINES = 3;

interface Props {
  phase: LivePhase;
  heard: string;
  onInterrupt: () => void;
  onEnd: () => void;
}

type VoiceState = 'silent' | 'preparing' | 'speaking';

const VOICE_STATES: Record<ReadAloudPhase, VoiceState> = {
  idle: 'silent',
  finished: 'silent',
  paused: 'silent',
  downloading: 'preparing',
  preparing: 'preparing',
  synthesizing: 'preparing',
  buffering: 'preparing',
  speaking: 'speaking',
};

const labelFor = (phase: LivePhase, voice: VoiceState): string => {
  if (phase === 'starting') return 'Getting ready…';
  if (phase === 'listening') return 'Listening';
  if (phase === 'hearing') return 'Hearing you';
  if (phase === 'transcribing') return 'Got it';
  if (phase === 'answering' && voice === 'preparing') return 'Preparing voice…';
  if (phase === 'answering' && voice === 'speaking') return 'Speaking';
  if (phase === 'answering') return 'Thinking';
  return '';
};

const hintFor = (phase: LivePhase): string => {
  if (phase === 'starting') return 'Loading speech models...';
  if (phase === 'listening') return 'Start talking, I am listening...';
  return '';
};

const domePhaseFor = (phase: LivePhase): VoiceDomePhase => {
  if (phase === 'listening' || phase === 'hearing') return 'listening';
  if (phase === 'transcribing' || phase === 'answering') return 'processing';
  return 'waiting';
};

const LiveModeBar = ({ phase, heard, onInterrupt, onEnd }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const voice = useReadAloudStore((state) => VOICE_STATES[state.phase]);
  const domeRef = useRef<VoiceDomeHandle>(null);

  useEffect(
    () =>
      listenToLiveAudio((chunk) =>
        domeRef.current?.pushChunk(Array.from(chunk))
      ),
    []
  );

  const isAnswering = phase === 'answering';
  const isPreparing =
    phase === 'starting' || (isAnswering && voice === 'preparing');
  const dark = isDarkTheme(theme);
  const shownText = heard || hintFor(phase);

  return (
    <View
      style={[
        styles.container,
        { paddingBottom: bottomBarPadding(insets.bottom) },
      ]}
      testID="live-mode-bar"
    >
      <Glass
        radius={COMPOSER_CARD_RADIUS}
        interactive={false}
        fallbackTint={theme.bg.chatBar}
      >
        <View style={styles.card}>
          <LoadingBorder
            active={isPreparing}
            radius={COMPOSER_CARD_RADIUS}
            colors={dark ? LOADING_BORDER_ON_DARK : LOADING_BORDER_ON_LIGHT}
          />
          <View pointerEvents="none" style={styles.dome}>
            <VoiceDome
              ref={domeRef}
              phase={domePhaseFor(phase)}
              sampleRate={LIVE_SAMPLE_RATE_HZ}
              chunkSeconds={LIVE_CHUNK_SECONDS}
              cornerRadius={COMPOSER_CARD_RADIUS}
              maxHeight={DOME_MAX_RISE}
              palette={dark ? VOICE_DOME_PALETTE : VOICE_DOME_PALETTE_ON_LIGHT}
            />
          </View>
          <Text
            style={heard ? styles.heard : styles.hint}
            numberOfLines={HEARD_VISIBLE_LINES}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            testID="live-mode-heard"
          >
            {shownText}
          </Text>
          <View style={styles.actionRow}>
            <CircleButton
              icon={CloseIcon}
              onPress={onEnd}
              {...composerControlColors(theme)}
              color={theme.text.onChatBar}
              testID="live-mode-end"
            />
            <Text
              style={styles.label}
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
              testID="live-mode-phase"
            >
              {labelFor(phase, voice)}
            </Text>
            <View style={isAnswering ? undefined : dimmedOpacity}>
              <CircleButton
                icon={PauseIcon}
                onPress={onInterrupt}
                disabled={!isAnswering}
                {...composerControlColors(theme)}
                color={theme.text.onChatBar}
                testID="live-mode-interrupt"
              />
            </View>
          </View>
        </View>
      </Glass>
    </View>
  );
};

export default LiveModeBar;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: space.four,
    },
    card: {
      justifyContent: 'space-between',
      borderRadius: COMPOSER_CARD_RADIUS,
      padding: space.four,
      gap: space.three,
      overflow: 'hidden',
    },
    dome: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: DOME_HEIGHT,
    },
    heard: {
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.onChatBar,
    },
    hint: {
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.onChatBarMuted,
    },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    label: {
      flex: 1,
      textAlign: 'center',
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.onChatBarMuted,
    },
  });
