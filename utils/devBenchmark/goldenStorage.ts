import AsyncStorage from '@react-native-async-storage/async-storage';

const GOLDEN_STORE_KEY = 'dev_benchmark_goldens';

type Goldens = Record<string, string>;

const keyOf = (deviceKey: string, catalogId: string): string =>
  `${deviceKey}|${catalogId}`;

const loadAll = async (): Promise<Goldens> => {
  try {
    const text = await AsyncStorage.getItem(GOLDEN_STORE_KEY);
    return text ? (JSON.parse(text) as Goldens) : {};
  } catch {
    return {};
  }
};

export const loadGolden = async (
  deviceKey: string,
  catalogId: string
): Promise<string | null> =>
  (await loadAll())[keyOf(deviceKey, catalogId)] ?? null;

export const saveGolden = async (
  deviceKey: string,
  catalogId: string,
  prefix: string
): Promise<void> => {
  const all = await loadAll();
  all[keyOf(deviceKey, catalogId)] = prefix;
  await AsyncStorage.setItem(GOLDEN_STORE_KEY, JSON.stringify(all));
};
