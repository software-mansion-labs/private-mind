import React, { useRef, useState } from 'react';
import {
  Text,
  StyleSheet,
  Alert,
  Platform,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useModelStore } from '../../store/modelStore';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import TextFieldInput from '../../components/TextFieldInput';
import { fontSizes, fontFamily } from '../../styles/fontStyles';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import PrimaryButton from '../../components/PrimaryButton';
import { ScrollView } from 'react-native-gesture-handler';
import Toast from 'react-native-toast-message';
import { Theme } from '../../styles/colors';
import { CustomKeyboardAvoidingView } from '../../components/CustomKeyboardAvoidingView';
import { space } from '../../constants/design-system';
import {
  CAPPED_TEXT_MAX_SCALE,
  EXTENDED_TEXT_MAX_SCALE,
} from '../../constants/font-scale';

export interface RemoteModelFormState {
  remoteModelPath: string;
  remoteTokenizerPath: string;
  remoteTokenizerConfigPath: string;
}

export default function AddRemoteModelScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const addModelToDB = useModelStore((state) => state.addModelToDB);

  const [
    { remoteModelPath, remoteTokenizerPath, remoteTokenizerConfigPath },
    setFormState,
  ] = useState<RemoteModelFormState>({
    remoteModelPath: '',
    remoteTokenizerPath: '',
    remoteTokenizerConfigPath: '',
  });

  const setFormField = <K extends keyof RemoteModelFormState>(
    field: K,
    value: RemoteModelFormState[K]
  ) => {
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSave = async () => {
    if (
      !remoteModelPath ||
      !remoteTokenizerPath ||
      !remoteTokenizerConfigPath
    ) {
      Alert.alert('Missing Fields', 'Please provide all necessary URLs.');
      return;
    }

    const modelName =
      remoteModelPath.split('/').pop()?.split('.')[0] || `model-${Date.now()}`;

    await addModelToDB({
      modelName,
      isDownloaded: false,
      source: 'remote',
      modelPath: remoteModelPath,
      tokenizerPath: remoteTokenizerPath,
      tokenizerConfigPath: remoteTokenizerConfigPath,
    });

    Toast.show({
      type: 'defaultToast',
      text1: `${modelName} has been successfully added`,
    });

    router.back();
  };

  const scrollToBottom = async () => {
    if (Platform.OS === 'ios') {
      await new Promise((resolve) => setTimeout(resolve, 25));
      scrollViewRef.current?.scrollTo({ y: 500, animated: true });
    }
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
          ref={scrollViewRef}
        >
          <Text
            style={styles.description}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            Add a model from HuggingFace or other external sources. You'll need
            the model and tokenizer URLs.
          </Text>

          <View style={styles.textFieldSection}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Model URL
            </Text>
            <TextFieldInput
              value={remoteModelPath}
              multiline={true}
              onChangeText={(text) => setFormField('remoteModelPath', text)}
              placeholder="Enter external model URL"
            />
          </View>

          <View style={styles.textFieldSection}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Tokenizer URL
            </Text>
            <TextFieldInput
              value={remoteTokenizerPath}
              multiline={true}
              onChangeText={(text) => setFormField('remoteTokenizerPath', text)}
              placeholder="Enter external tokenizer URL"
              onFocus={scrollToBottom}
            />
          </View>

          <View style={styles.textFieldSection}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Tokenizer Config URL
            </Text>
            <TextFieldInput
              value={remoteTokenizerConfigPath}
              multiline={true}
              onChangeText={(text) =>
                setFormField('remoteTokenizerConfigPath', text)
              }
              placeholder="Enter external config URL"
              onFocus={scrollToBottom}
            />
          </View>
        </ScrollView>
        <PrimaryButton text="Add model" onPress={handleSave} />
      </View>
      <GlassScreenHeader
        title="Add External Model"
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
      paddingBottom: space.four,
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
