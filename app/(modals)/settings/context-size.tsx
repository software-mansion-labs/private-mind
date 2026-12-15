import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ScrollView } from 'react-native-gesture-handler';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { ContextSizeSelector } from '../../../components/settings/ContextSizeSelector';
import { CONVERSATION_MEMORY_LABEL } from '../../../constants/conversation-memory-copy';
import { space } from '../../../constants/design-system';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useLLMStore } from '../../../store/llmStore';
import { Theme } from '../../../styles/colors';

export default function ContextSizeScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const isResponding = useLLMStore(
    (state) => state.isGenerating || state.isProcessingPrompt
  );

  const handleBack = () => router.back();

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ContextSizeSelector
          disabled={isResponding}
          label={CONVERSATION_MEMORY_LABEL}
        />
      </ScrollView>
      <GlassScreenHeader
        title={CONVERSATION_MEMORY_LABEL}
        onBack={handleBack}
        sheet
      />
    </View>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    content: {
      paddingTop: headerHeight + space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
  });
