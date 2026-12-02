import React, { useCallback, useMemo, useRef } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import type { ReverbLanguage } from 'react-native-executorch';
import { useCustomVoiceStore } from '../../store/customVoiceStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { CustomVoiceInfo } from '../../utils/read-aloud/custom-voice/customVoiceFormat';
import {
  chosenVoiceKey,
  customVoiceKey,
  presetVoiceLabel,
  presetVoicesFor,
} from '../../utils/read-aloud/readAloudVoices';
import { space } from '../../constants/design-system';
import {
  CreateVoiceTile,
  ReadAloudVoiceTile,
  VOICE_TILE_GAP,
  VOICE_TILE_SIZE,
} from './ReadAloudVoiceTile';

const CAROUSEL_INSET = space.four;
const VOICE_TILE_STEP = VOICE_TILE_SIZE + VOICE_TILE_GAP;

interface CarouselVoice {
  key: string;
  label: string;
  custom?: CustomVoiceInfo;
}

const centeredTileOffset = (index: number, viewportWidth: number) =>
  Math.max(
    0,
    CAROUSEL_INSET +
      index * VOICE_TILE_STEP +
      VOICE_TILE_SIZE / 2 -
      viewportWidth / 2
  );

interface Props {
  language: ReverbLanguage;
  onDeleteVoice: (voice: CustomVoiceInfo) => void;
  onCreateVoice: () => void;
}

export const ReadAloudVoiceCarousel = ({
  language,
  onDeleteVoice,
  onCreateVoice,
}: Props) => {
  const allCustomVoices = useCustomVoiceStore((state) => state.voices);
  const choices = useSettingsStore((state) => state.readAloudVoices);
  const setReadAloudVoice = useSettingsStore(
    (state) => state.setReadAloudVoice
  );
  const selectedKey = chosenVoiceKey(language, choices);

  const voices = useMemo<CarouselVoice[]>(
    () => [
      ...presetVoicesFor(language).map((voice) => ({
        key: voice,
        label: presetVoiceLabel(voice),
      })),
      ...allCustomVoices
        .filter((voice) => voice.language === language)
        .map((voice) => ({
          key: customVoiceKey(voice.id),
          label: voice.name,
          custom: voice,
        })),
    ],
    [allCustomVoices, language]
  );
  const selectedIndex = voices.findIndex((voice) => voice.key === selectedKey);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const viewportWidth = useRef(0);
  const scrolledToSelected = useRef(false);

  const scrollSelectedIntoView = useCallback(() => {
    if (scrolledToSelected.current) return;
    if (viewportWidth.current === 0 || selectedIndex < 0) return;
    scrolledToSelected.current = true;
    scrollRef.current?.scrollTo({
      x: centeredTileOffset(selectedIndex, viewportWidth.current),
      animated: false,
    });
  }, [selectedIndex]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      viewportWidth.current = event.nativeEvent.layout.width;
      scrollSelectedIntoView();
    },
    [scrollSelectedIntoView]
  );

  const renderVoice = (voice: CarouselVoice) => {
    const { custom } = voice;
    const handleSelect = () => setReadAloudVoice(language, voice.key);
    const handleDelete = custom ? () => onDeleteVoice(custom) : undefined;
    return (
      <ReadAloudVoiceTile
        key={voice.key}
        language={language}
        voice={voice.key}
        label={voice.label}
        selected={voice.key === selectedKey}
        onSelect={handleSelect}
        onDelete={handleDelete}
      />
    );
  };

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.carousel}
      contentContainerStyle={styles.content}
      onLayout={handleLayout}
      onContentSizeChange={scrollSelectedIntoView}
      testID="read-aloud-voice-carousel"
    >
      {voices.map(renderVoice)}
      <CreateVoiceTile onPress={onCreateVoice} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  carousel: {
    marginHorizontal: -CAROUSEL_INSET,
    marginBottom: space.three,
  },
  content: {
    gap: VOICE_TILE_GAP,
    paddingHorizontal: CAROUSEL_INSET,
  },
});
