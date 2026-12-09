export const MODEL_CATALOG_URL =
  process.env.EXPO_PUBLIC_MODEL_CATALOG_URL ??
  'https://software-mansion-labs.github.io/private-mind/model-catalog-v4.json';

export const MODEL_CATALOG_FETCH_TIMEOUT_MS = 3000;

export const MODEL_CATALOG_STARTUP_WAIT_MS = 600;

export const MODEL_CATALOG_CACHE_KEY = `model_catalog_cache:${MODEL_CATALOG_URL}`;
