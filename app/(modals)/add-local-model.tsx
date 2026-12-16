import React, { useState } from 'react';
import { Text, StyleSheet, Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useModelStore } from '../../store/modelStore';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import { fontSizes, fontFamily } from '../../styles/fontStyles';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import PrimaryButton from '../../components/PrimaryButton';
import { ScrollView } from 'react-native-gesture-handler';
import UploadInput from '../../components/UploadInput';
import Toast from 'react-native-toast-message';
import { Theme } from '../../styles/colors';
import { CustomKeyboardAvoidingView } from '../../components/CustomKeyboardAvoidingView';
import { space } from '../../constants/design-system';
import {
  CAPPED_TEXT_MAX_SCALE,
  EXTENDED_TEXT_MAX_SCALE,
} from '../../constants/font-scale';

type LocalFile = {
  name: string;
  size: number | null;
  uri: string;
};

export interface LocalModelFormState {
  localModelPath: LocalFile | null;
  localTokenizerPath: LocalFile | null;
  localTokenizerConfigPath: LocalFile | null;
}

export default function AddLocalModelScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const addModelToDB = useModelStore((state) => state.addModelToDB);

  const [
    { localModelPath, localTokenizerPath, localTokenizerConfigPath },
    setFormState,
  ] = useState<LocalModelFormState>({
    localModelPath: null,
    localTokenizerPath: null,
    localTokenizerConfigPath: null,
  });

  const setFormField = <K extends keyof LocalModelFormState>(
    field: K,
    value: LocalModelFormState[K]
  ) => {
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSave = async () => {
    if (!localModelPath || !localTokenizerPath || !localTokenizerConfigPath) {
      Alert.alert('Missing Fields', 'Please select all necessary files.');
      return;
    }
    const modelName = localModelPath.name.split('.')[0];
    await addModelToDB({
      modelName,
      isDownloaded: true,
      source: 'local',
      modelPath: `file://${localModelPath.uri}`,
      tokenizerPath: `file://${localTokenizerPath.uri}`,
      tokenizerConfigPath: `file://${localTokenizerConfigPath.uri}`,
      modelSize: localModelPath.size! / 1024 / 1024 / 1024,
    });
    Toast.show({
      type: 'defaultToast',
      text1: `${modelName} has been successfully added`,
    });
    router.back();
  };

  return (
    <CustomKeyboardAvoidingView
      isModalScreen
      style={styles.keyboardAvoidingView}
    >
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollViewContent}
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={styles.description}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            Add a model using existing files in your phone storage.
          </Text>
          <View style={styles.textFieldSection}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Model File
            </Text>
            <UploadInput
              fileInfo={localModelPath}
              onChange={(file) => setFormField('localModelPath', file)}
            />
          </View>
          <View style={styles.textFieldSection}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Tokenizer File
            </Text>
            <UploadInput
              fileInfo={localTokenizerPath}
              onChange={(file) => setFormField('localTokenizerPath', file)}
            />
          </View>
          <View style={styles.textFieldSection}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Tokenizer Config File
            </Text>
            <UploadInput
              fileInfo={localTokenizerConfigPath}
              onChange={(file) =>
                setFormField('localTokenizerConfigPath', file)
              }
            />
          </View>
        </ScrollView>
        <PrimaryButton text="Add model" onPress={handleSave} />
      </View>
      <GlassScreenHeader
        title="Add Local Model"
        onBack={() => router.back()}
        icon="close"
        sheet
      />
    </CustomKeyboardAvoidingView>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    keyboardAvoidingView: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    container: {
      flex: 1,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + 16,
      justifyContent: 'space-between',
    },
    scrollViewContent: {
      gap: space.six,
      paddingTop: headerHeight + 24,
      paddingBottom: space.six,
    },
    description: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    textFieldSection: {
      gap: space.four,
    },
    label: {
      fontSize: fontSizes.md,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
  });
