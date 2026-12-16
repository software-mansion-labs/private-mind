import React, { useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView } from 'react-native-gesture-handler';
import Toast from 'react-native-toast-message';
import { CustomKeyboardAvoidingView } from '../../components/CustomKeyboardAvoidingView';
import EntryButton from '../../components/EntryButton';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../components/GlassScreenHeader';
import PrimaryButton from '../../components/PrimaryButton';
import TextFieldInput from '../../components/TextFieldInput';
import { space } from '../../constants/design-system';
import {
  CAPPED_TEXT_MAX_SCALE,
  EXTENDED_TEXT_MAX_SCALE,
} from '../../constants/font-scale';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useModelStore } from '../../store/modelStore';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { listHostedModels } from '../../utils/hostedLLMEngine';
import {
  HostedAddressError,
  hostedModelRecord,
  normalizeHostedAddress,
} from '../../utils/hostedModel';

interface HostedServer {
  baseUrl: string;
  modelIds: string[];
}

const UNREACHABLE_COPY =
  "Can't reach the Mac. Check the address, that the server is running and that both devices share a network.";
const NO_MODELS_COPY = 'The Mac answered, but it offers no models.';

export default function AddHostedModelScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ address?: string }>();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const addModelToDB = useModelStore((state) => state.addModelToDB);
  const [address, setAddress] = useState(params.address ?? '');
  const [server, setServer] = useState<HostedServer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const changeAddress = (text: string) => {
    setAddress(text);
    setServer(null);
    setProblem(null);
  };

  const findModels = async () => {
    Keyboard.dismiss();
    setServer(null);
    setProblem(null);
    setIsConnecting(true);
    try {
      const baseUrl = normalizeHostedAddress(address);
      const modelIds = await listHostedModels(baseUrl);
      setServer({ baseUrl, modelIds });
      if (modelIds.length === 0) setProblem(NO_MODELS_COPY);
    } catch (error) {
      setProblem(
        error instanceof HostedAddressError ? error.message : UNREACHABLE_COPY
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const addModel = async (baseUrl: string, modelId: string) => {
    const record = hostedModelRecord(baseUrl, modelId);
    const nameTaken = useModelStore
      .getState()
      .models.some((model) => model.modelName === record.modelName);
    if (nameTaken) {
      setProblem(`${record.modelName} is already added. Remove it first.`);
      return;
    }
    await addModelToDB(record);
    Toast.show({
      type: 'defaultToast',
      text1: `${record.modelName} has been successfully added`,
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
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={styles.body}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            Chat with a larger model running on your own Mac. With these models
            your messages, and any sources added to them, leave this phone and
            go to that Mac.
          </Text>
          <View style={styles.section}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Mac address
            </Text>
            <TextFieldInput
              value={address}
              onChangeText={changeAddress}
              placeholder="192.168.1.20:8080"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          {problem && (
            <Text
              style={styles.problem}
              accessibilityRole="alert"
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            >
              {problem}
            </Text>
          )}
          {server?.modelIds.map((modelId) => (
            <EntryButton
              key={modelId}
              text={modelId}
              onPress={() => void addModel(server.baseUrl, modelId)}
            />
          ))}
        </ScrollView>
        <PrimaryButton
          text={isConnecting ? 'Connecting…' : 'Find models'}
          disabled={isConnecting || !address.trim()}
          onPress={() => void findModels()}
        />
      </View>
      <GlassScreenHeader
        title="Model on your Mac"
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
      paddingBottom: theme.insets.bottom + space.four,
      justifyContent: 'space-between',
    },
    scrollViewContent: {
      gap: space.four,
      paddingTop: headerHeight + space.six,
      paddingBottom: space.four,
    },
    section: {
      gap: space.two,
    },
    body: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    label: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    problem: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.md,
      color: theme.text.error,
    },
  });
