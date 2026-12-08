import type { LaunchOutcome } from '../../modules/phone-controls';
import { foldForMatching } from '../queryTerms';
import type { ChatTool, ToolConfirmation } from './chatTools';
import { clippedText, missingArgument, stringArgument } from './toolArguments';

export interface InstalledApp {
  label: string;
  packageName: string;
}

export type MusicOutcome = LaunchOutcome | 'opened-search';

export interface MusicPlayback {
  result: MusicOutcome;
  app?: InstalledApp;
}

export interface MusicPlayer {
  apps: () => Promise<InstalledApp[]>;
  play: (query: string, app?: InstalledApp) => Promise<MusicPlayback>;
}

export interface PhoneControlDeps {
  music?: MusicPlayer;
  setFlashlight?: (on: boolean) => Promise<boolean>;
  apps?: {
    list: () => InstalledApp[];
    open: (packageName: string) => Promise<boolean>;
  };
}

const MUSIC_QUERY_MAX_CHARS = 120;
const MAX_LISTED_APPS = 5;

const NO_MUSIC_APP =
  'This phone has no music app that takes play requests, so nothing is playing. Say so in one sentence and suggest installing or opening a music app.';
const ON_WORDS = new Set(['on', 'true', '1', 'yes', 'wlacz', 'wlaczona']);
const OFF_WORDS = new Set(['off', 'false', '0', 'no', 'wylacz', 'wylaczona']);
const YT_SHORTHAND = /\byt\b/gi;

const outcome = (done: boolean, success: string, failure: string) =>
  done ? `Done: ${success}` : `Failed: ${failure}`;

const musicQueryOf = (args: Record<string, unknown>): string | null => {
  const query = stringArgument(args, 'query');
  return query ? clippedText(query, MUSIC_QUERY_MAX_CHARS) : null;
};

const withYouTubeSpelledOut = (text: string): string =>
  text.replace(YT_SHORTHAND, 'YouTube');

const musicAppNamed = (
  name: string,
  apps: InstalledApp[]
): InstalledApp | undefined => {
  const spelledOut = apps.map((app) => ({
    ...app,
    label: withYouTubeSpelledOut(app.label),
  }));
  const [match] = appsNamed(withYouTubeSpelledOut(name), spelledOut);
  return match && apps[spelledOut.indexOf(match)];
};

type MusicRequest = { query: string; app?: InstalledApp } | { error: string };

const listedApps = (apps: InstalledApp[]): string =>
  apps
    .slice(0, MAX_LISTED_APPS)
    .map((app) => app.label)
    .join(', ');

const musicRequestOf = async (
  args: Record<string, unknown>,
  music: MusicPlayer
): Promise<MusicRequest> => {
  const query = musicQueryOf(args);
  if (!query) return { error: missingArgument('play_music', 'query') };
  const name = stringArgument(args, 'app');
  if (!name) return { query };
  const apps = await music.apps();
  const app = musicAppNamed(name, apps);
  if (app) return { query, app };
  const installed =
    apps.length > 0 ? ` Music apps on this phone: ${listedApps(apps)}.` : '';
  return {
    error: `Error: ${name} is not installed or cannot play music on this phone.${installed} Ask the user which one to use.`,
  };
};

const playerName = (app?: InstalledApp) => app?.label ?? 'the music app';

const describePlayOutcome = (
  { result, app }: MusicPlayback,
  query: string
): string => {
  switch (result) {
    case 'launched':
      return `Done: ${playerName(app)} got "${query}". Depending on the app it starts playing or shows results the user starts with one tap.`;
    case 'choosing-app':
      return `Not playing yet: Android asked the user which app should play "${query}". Tell them to pick one; choosing Always makes it the default.`;
    case 'opened-search':
      return `Not playing yet: ${playerName(app)} opened its search for "${query}", and the user starts a result with one tap. Tell them so.`;
    case 'failed':
      return `Failed: ${playerName(app)} did not accept the request.`;
  }
};

const playMusicTool = (deps: PhoneControlDeps): ChatTool => ({
  label: 'Play music',
  kind: 'action',
  preview: (args) => musicQueryOf(args) ?? undefined,
  schema: {
    name: 'play_music',
    description: 'Play music in the music app.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'song, artist, album, playlist or genre',
        },
        app: { type: 'string', description: 'app the user named' },
      },
      required: ['query'],
    },
  },
  confirmation: async (args): Promise<ToolConfirmation> => {
    if (!deps.music) return { error: NO_MUSIC_APP };
    const request = await musicRequestOf(args, deps.music);
    if ('error' in request) return request;
    return {
      title: 'Play music?',
      detail: request.app
        ? `${request.query} · ${request.app.label}`
        : request.query,
      confirmLabel: 'Play',
    };
  },
  execute: async (args) => {
    if (!deps.music) return NO_MUSIC_APP;
    const request = await musicRequestOf(args, deps.music);
    if ('error' in request) return request.error;
    return describePlayOutcome(
      await deps.music.play(request.query, request.app),
      request.query
    );
  },
});

export const flashlightStateOf = (raw: string | null): boolean | null => {
  if (!raw) return null;
  const word = foldForMatching(raw).trim();
  if (ON_WORDS.has(word)) return true;
  if (OFF_WORDS.has(word)) return false;
  return null;
};

const flashlightTool = (
  setFlashlight: (on: boolean) => Promise<boolean>
): ChatTool => ({
  label: 'Flashlight',
  kind: 'action',
  schema: {
    name: 'set_flashlight',
    description: "Turn the phone's flashlight on or off.",
    parameters: {
      type: 'object',
      properties: { state: { type: 'string', description: 'on or off' } },
      required: ['state'],
    },
  },
  confirmation: (args): ToolConfirmation => {
    const on = flashlightStateOf(stringArgument(args, 'state'));
    if (on === null)
      return { error: missingArgument('set_flashlight', 'state') };
    return on
      ? { title: 'Flashlight', detail: 'On', confirmLabel: 'Turn on' }
      : { title: 'Flashlight', detail: 'Off', confirmLabel: 'Turn off' };
  },
  execute: async (args) => {
    const on = flashlightStateOf(stringArgument(args, 'state'));
    if (on === null) return missingArgument('set_flashlight', 'state');
    return outcome(
      await setFlashlight(on),
      `the flashlight is ${on ? 'on' : 'off'}.`,
      'the flashlight could not be switched; the camera may be in use.'
    );
  },
});

const appKey = (text: string): string =>
  foldForMatching(text).replace(/[^\p{L}\p{N}]+/gu, '');

export const appsNamed = (
  name: string,
  apps: InstalledApp[]
): InstalledApp[] => {
  const wanted = appKey(name);
  if (!wanted) return [];
  const exact = apps.filter((app) => appKey(app.label) === wanted);
  if (exact.length > 0) return exact;
  const starting = apps.filter((app) => appKey(app.label).startsWith(wanted));
  if (starting.length > 0) return starting;
  return apps.filter((app) => appKey(app.label).includes(wanted));
};

const resolveApp = (
  args: Record<string, unknown>,
  apps: NonNullable<PhoneControlDeps['apps']>
): InstalledApp | { error: string } => {
  const name = stringArgument(args, 'name');
  if (!name) return { error: missingArgument('open_app', 'name') };
  const found = appsNamed(name, apps.list());
  if (found.length === 0) {
    return { error: `Error: no app named "${name}" is installed.` };
  }
  if (found.length > 1) {
    return {
      error: `Error: several apps match "${name}": ${found
        .slice(0, MAX_LISTED_APPS)
        .map((app) => app.label)
        .join(', ')}. Ask the user which one.`,
    };
  }
  return found[0];
};

const openAppTool = (
  apps: NonNullable<PhoneControlDeps['apps']>
): ChatTool => ({
  label: 'Open app',
  kind: 'action',
  schema: {
    name: 'open_app',
    description: 'Open an app installed on this phone.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: 'app name' } },
      required: ['name'],
    },
  },
  confirmation: (args): ToolConfirmation => {
    const app = resolveApp(args, apps);
    if ('error' in app) return app;
    return { title: 'Open this app?', detail: app.label, confirmLabel: 'Open' };
  },
  execute: async (args) => {
    const app = resolveApp(args, apps);
    if ('error' in app) return app.error;
    return outcome(
      await apps.open(app.packageName),
      `${app.label} is open.`,
      `${app.label} could not be opened.`
    );
  },
});

export const createPhoneTools = (deps: PhoneControlDeps): ChatTool[] => [
  playMusicTool(deps),
  ...(deps.setFlashlight ? [flashlightTool(deps.setFlashlight)] : []),
  ...(deps.apps ? [openAppTool(deps.apps)] : []),
];
