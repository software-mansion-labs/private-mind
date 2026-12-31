export const HOSTED_MODEL_FAMILY = 'Connected';
export const HOSTED_CONTEXT_WINDOW_TOKENS = 16384;
export const HOSTED_CONNECT_TIMEOUT_MS = 5_000;
export const HOSTED_OWN_NETWORK_CONNECT_TIMEOUT_MS = 1_500;
export const BIGGER_MODEL_RETRY_AFTER_MS = 120_000;
export const HOSTED_STAYS_WARM_MS = 240_000;
export const HOSTED_WARM_UP_TIMEOUT_MS = 60_000;
export const HOSTED_FIRST_TOKEN_TIMEOUT_MS = 120_000;
export const HOSTED_SILENCE_TIMEOUT_MS = 20_000;
export const HOSTED_OWN_NETWORK_SILENCE_TIMEOUT_MS = 6_000;
export const HOSTED_DEFAULT_MAX_TOKENS = 4096;
export const HOSTED_PORTS_TRIED_WITHOUT_ONE = ['11434', '1234', '8080'];

export interface HostedPlace {
  onOwnNetwork: boolean;
  host: string;
}

export type HostedFailure =
  | 'unreachable'
  | 'keyRefused'
  | 'keyMissing'
  | 'outOfCredit'
  | 'busy'
  | 'modelGone'
  | 'wentSilent'
  | 'other';

const nameOf = (place: HostedPlace) =>
  place.onOwnNetwork ? 'your computer' : place.host;

export const hostedPill = (place: HostedPlace) =>
  `${place.onOwnNetwork ? 'Your computer' : place.host} answers`;

export const hostedNote = (place: HostedPlace) =>
  place.onOwnNetwork
    ? 'This chat is sent to a computer on your network, which answers it.'
    : `This chat is sent over the internet to ${place.host}, which answers it.`;

export const hostedStartingLabel = (place: HostedPlace) =>
  `Connecting to ${nameOf(place)}…`;

export const hostedPrivacyIntro = (place: HostedPlace) =>
  place.onOwnNetwork
    ? 'This model runs on a computer on your network, not on this phone. What you write, and any sources added to it, are sent there over your network without encryption, so use it on a network you trust.'
    : `This model runs at ${place.host}, not on this phone. What you write, and any sources added to it, are sent there over the internet and handled under that service's terms.`;

export const OWN_NETWORK_UNENCRYPTED_WARNING =
  'A computer on your own network is reached without encryption. Anyone on the same Wi-Fi could read what you send, so connect only on a network you trust.';

export const MIXED_CHAT_NOTE =
  'Some answers in this chat came from outside this phone.';
export const DOCUMENT_QUESTIONS_LEAVE_NOTE =
  'Questions about documents in this chat are answered by your computer.';
export const HARD_QUESTIONS_LEAVE_NOTE =
  'Hard questions in this chat can go to your connected model.';
export const DOCUMENT_QUESTIONS_LEAVE_LABEL = 'Documents go to your computer';
export const HARD_QUESTIONS_LEAVE_LABEL = 'Hard questions may leave';
export const AUTO_HYBRID_LABEL = 'Send hard questions to a bigger model';
export const AUTO_HYBRID_DESCRIPTION =
  'The model on this phone decides. Easy and personal questions stay here; hard ones go to your connected model. Chats with images or web search always stay on the phone.';
export const DOCUMENTS_TO_COMPUTER_LABEL = 'Let your computer read documents';
export const DOCUMENTS_TO_COMPUTER_DESCRIPTION =
  'When a chat has files or sources, the parts that match your question are sent to the model on your computer, which writes the answer. They travel over your network without encryption. Turn this off to keep documents on this phone.';
export const PHONE_ANSWERS_INSTEAD =
  "The bigger model can't be reached, so this phone answers.";
export const BIGGER_MODEL_REFUSED_KEY =
  'The bigger model refused its API key, so this phone answers. Connect it again to fix this.';
const KEY_FAILURES: HostedFailure[] = ['keyRefused', 'keyMissing'];
export const phoneAnswersInsteadCopy = (failure: HostedFailure): string =>
  KEY_FAILURES.includes(failure)
    ? BIGGER_MODEL_REFUSED_KEY
    : PHONE_ANSWERS_INSTEAD;
export const MIXED_CHAT_LABEL = 'Some answers came from outside this phone';
export const ASK_BIGGER_MODEL_LABEL = 'Ask a bigger model';

export const HOSTED_PRIVACY_WEB_NOTE =
  'Web search and links you share also send a short search query or the link to fetch results.';

const UNREACHABLE_HINT = {
  ownNetwork:
    'Check that it is awake, its server is running and both devices share a network.',
  internet: 'Check your internet connection.',
};

export const hostedFailureCopy = (
  failure: HostedFailure,
  place: HostedPlace
): string => {
  switch (failure) {
    case 'keyRefused':
      return `${place.host} refused the API key. Check the key and add the model again.`;
    case 'keyMissing':
      return `${place.host} needs an API key.`;
    case 'outOfCredit':
      return `The account at ${place.host} has no credit left for this model.`;
    case 'busy':
      return `${place.host} is busy or rate limited. Try again in a moment.`;
    case 'modelGone':
      return `${place.onOwnNetwork ? 'Your computer' : place.host} no longer offers this model.`;
    case 'wentSilent':
      return `${place.onOwnNetwork ? 'Your computer' : place.host} stopped answering.`;
    case 'unreachable':
    case 'other':
      return `Can't reach ${nameOf(place)}. ${
        place.onOwnNetwork
          ? UNREACHABLE_HINT.ownNetwork
          : UNREACHABLE_HINT.internet
      }`;
  }
};
export const USE_AS_BIGGER_MODEL_LABEL = 'Use as the bigger model';
export const BIGGER_MODEL_CHOSEN = (modelName: string) =>
  `${modelName} is now the bigger model`;
