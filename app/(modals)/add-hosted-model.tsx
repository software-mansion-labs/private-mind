import React, { useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native';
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
import {
  hostedFailureCopy,
  OWN_NETWORK_UNENCRYPTED_WARNING,
  type HostedPlace,
} from '../../constants/hosted-models';
import { saveHostedApiKey } from '../../utils/hostedCredentials';
import {
  addressIsOnOwnNetwork,
  HostedAddressError,
  hostedModelRecordAmong,
  hostedPairingFromLink,
  hostedPlaceAt,
  isSameHostedModel,
} from '../../utils/hostedModel';
import {
  findHostedServer,
  hostedModelsMatching,
  HostedServerNotFound,
  type HostedServer,
} from '../../utils/hostedServerSearch';

const NO_MODELS_COPY = 'The server answered, but it offers no models.';
const LOCAL_NETWORK_CONSENT_HINT =
  ' If iOS just asked about devices on your local network, allow it and try again.';
const NOWHERE_YET: HostedPlace = { onOwnNetwork: true, host: 'that address' };
const SEARCH_APPEARS_ABOVE = 8;
const MODELS_SHOWN_AT_ONCE = 30;

const placeTypedAs = (address: string): HostedPlace => {
  const host = address
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/[:/].*$/, '');
  return host ? hostedPlaceAt(`https://${host}`) : NOWHERE_YET;
};

export default function AddHostedModelScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ address?: string; key?: string }>();
  const paired = hostedPairingFromLink(params);
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const addModelToDB = useModelStore((state) => state.addModelToDB);
  const [address, setAddress] = useState(paired.address);
  const [apiKey, setApiKey] = useState(paired.apiKey);
  const [search, setSearch] = useState('');
  const [server, setServer] = useState<HostedServer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const forgetServer = () => {
    setServer(null);
    setProblem(null);
    setSearch('');
  };

  const changeAddress = (text: string) => {
    setAddress(text);
    forgetServer();
  };

  const changeApiKey = (text: string) => {
    setApiKey(text);
    forgetServer();
  };

  const findModels = async () => {
    Keyboard.dismiss();
    forgetServer();
    setIsConnecting(true);
    try {
      const found = await findHostedServer(address, apiKey.trim() || null);
      setServer(found);
      if (found.modelIds.length === 0) setProblem(NO_MODELS_COPY);
    } catch (error) {
      if (error instanceof HostedAddressError) setProblem(error.message);
      else {
        const failure =
          error instanceof HostedServerNotFound ? error.failure : 'unreachable';
        const place = placeTypedAs(address);
        const consentMayBePending =
          Platform.OS === 'ios' &&
          place.onOwnNetwork &&
          failure === 'unreachable';
        setProblem(
          hostedFailureCopy(failure, place) +
            (consentMayBePending ? LOCAL_NETWORK_CONSENT_HINT : '')
        );
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const addModel = async (baseUrl: string, modelId: string) => {
    const { models } = useModelStore.getState();
    const record = hostedModelRecordAmong(models, baseUrl, modelId);
    const sameName = models.find(
      (model) => model.modelName === record.modelName
    );
    if (sameName && !isSameHostedModel(sameName, record)) {
      setProblem(`${record.modelName} is already added. Remove it first.`);
      return;
    }
    if (sameName) {
      await saveHostedApiKey(baseUrl, apiKey);
      Toast.show({
        type: 'defaultToast',
        text1: `${record.modelName} now uses this key`,
      });
      router.back();
      return;
    }
    await saveHostedApiKey(baseUrl, apiKey);
    await addModelToDB(record);
    Toast.show({
      type: 'defaultToast',
      text1: `${record.modelName} has been successfully added`,
    });
    router.back();
  };

  const hasModelsToPick = !!server && server.modelIds.length > 0;
  const matchingModels = server
    ? hostedModelsMatching(server.modelIds, search)
    : [];
  const shownModels = matchingModels.slice(0, MODELS_SHOWN_AT_ONCE);
  const hiddenModelCount = matchingModels.length - shownModels.length;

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
          {!hasModelsToPick && (
            <Text
              style={styles.body}
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            >
              Chat with a model that runs somewhere else: on your own computer
              (Ollama, LM Studio, MLX) or at a service such as OpenRouter. With
              these models your messages, and any sources added to them, leave
              this phone.
            </Text>
          )}
          <View style={styles.section}>
            <Text
              style={styles.label}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              Address
            </Text>
            <TextFieldInput
              value={address}
              onChangeText={changeAddress}
              placeholder="192.168.1.20 or openrouter.ai/api"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="search"
              onSubmitEditing={() => void findModels()}
            />
          </View>
          {addressIsOnOwnNetwork(address) && (
            <Text
              style={styles.warning}
              testID="own-network-unencrypted-warning"
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            >
              {OWN_NETWORK_UNENCRYPTED_WARNING}
            </Text>
          )}
          {!hasModelsToPick && (
            <View style={styles.section}>
              <Text
                style={styles.label}
                maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              >
                API key (optional)
              </Text>
              <TextFieldInput
                value={apiKey}
                onChangeText={changeApiKey}
                placeholder="Only if the server asks for one"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                returnKeyType="search"
                onSubmitEditing={() => void findModels()}
              />
            </View>
          )}
          {problem && (
            <Text
              style={styles.problem}
              accessibilityRole="alert"
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            >
              {problem}
            </Text>
          )}
          {server && server.modelIds.length > SEARCH_APPEARS_ABOVE && (
            <TextFieldInput
              value={search}
              onChangeText={setSearch}
              placeholder={`Search ${server.modelIds.length} models`}
              autoCapitalize="none"
              autoCorrect={false}
            />
          )}
          {server &&
            shownModels.map((modelId) => (
              <EntryButton
                key={modelId}
                text={modelId}
                onPress={() => void addModel(server.baseUrl, modelId)}
              />
            ))}
          {hiddenModelCount > 0 && (
            <Text
              style={styles.body}
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            >
              {hiddenModelCount} more. Search to narrow the list.
            </Text>
          )}
        </ScrollView>
        {!hasModelsToPick && (
          <PrimaryButton
            text={isConnecting ? 'Connecting…' : 'Find models'}
            disabled={isConnecting || !address.trim()}
            onPress={() => void findModels()}
          />
        )}
      </View>
      <GlassScreenHeader
        title="Connect a model"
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
    warning: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
