export const HOSTED_MODEL_FAMILY = 'On your Mac';
export const HOSTED_CONTEXT_WINDOW_TOKENS = 16384;
export const HOSTED_CONNECT_TIMEOUT_MS = 5_000;
export const HOSTED_FIRST_TOKEN_TIMEOUT_MS = 120_000;
export const HOSTED_SILENCE_TIMEOUT_MS = 20_000;
export const HOSTED_DEFAULT_MAX_TOKENS = 4096;

export const hostedModelUnreachableCopy = (modelName: string) =>
  `Can't reach ${modelName}. Check that the Mac is awake, its server is running and both devices share a network.`;

export const HOSTED_UNREACHABLE_ERROR =
  "Can't reach your Mac. Check that it is awake and its server is running.";

export const HOSTED_PILL = 'Answers from your Mac';
export const HOSTED_NOTE = 'This chat is sent to your Mac, which answers it.';
export const HOSTED_MODEL_STARTING_LABEL = 'Connecting to your Mac…';
export const HOSTED_PRIVACY_TITLE = 'Answers from your Mac';
export const HOSTED_PRIVACY_INTRO =
  'This model runs on your Mac, not on this phone. What you write, and any sources added to it, are sent there over your network.';
export const HOSTED_PRIVACY_WEB_NOTE =
  'Web search and links you share also send a short search query or the link to fetch results.';
