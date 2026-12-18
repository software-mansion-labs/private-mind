const SPOKEN_STYLE_INSTRUCTION =
  'This is a spoken conversation: your reply is read aloud. Answer in one to three short sentences, in plain speech. Do not use lists, headings, bold, emoji or code.';

const SPOKEN_HISTORY_MESSAGES = 7;

export interface LiveTurnExtras {
  thinking: boolean;
  sources: boolean;
  fullHistory: boolean;
  digest: boolean;
}

export const LEAN_LIVE_TURN: LiveTurnExtras = {
  thinking: false,
  sources: false,
  fullHistory: false,
  digest: false,
};

let liveModeOn = false;
let extras: LiveTurnExtras = LEAN_LIVE_TURN;

export const setSpokenStyle = (on: boolean) => {
  liveModeOn = on;
};

export const liveModeIsOn = (): boolean => liveModeOn;

export const setLiveTurnExtras = (allowed: Partial<LiveTurnExtras>) => {
  extras = { ...LEAN_LIVE_TURN, ...allowed };
};

export const liveTurnExtras = (): LiveTurnExtras => extras;

export const liveTurnSkips = (extra: keyof LiveTurnExtras): boolean =>
  liveModeOn && !extras[extra];

export const liveTurnForces = (extra: keyof LiveTurnExtras): boolean =>
  liveModeOn && extras[extra];

export const withSpokenStyle = (customInstructions: string): string => {
  if (!liveModeOn) return customInstructions;
  const own = customInstructions.trim();
  return own
    ? `${own}\n\n${SPOKEN_STYLE_INSTRUCTION}`
    : SPOKEN_STYLE_INSTRUCTION;
};

export const spokenHistory = <M extends { role: string }>(
  messages: M[]
): M[] => {
  if (!liveTurnSkips('fullHistory')) return messages;
  if (messages.length <= SPOKEN_HISTORY_MESSAGES) return messages;
  const recent = messages.slice(-SPOKEN_HISTORY_MESSAGES);
  const firstQuestion = recent.findIndex((message) => message.role === 'user');
  return firstQuestion > 0 ? recent.slice(firstQuestion) : recent;
};
