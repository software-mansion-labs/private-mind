import { Linking } from 'react-native';
import type { InstalledApp, MusicPlayer } from './phoneTools';

interface MusicApp {
  label: string;
  probe: string;
  searchUrl: (query: string) => string;
}

const IOS_MUSIC_APPS: MusicApp[] = [
  {
    label: 'YouTube Music',
    probe: 'youtubemusic://',
    searchUrl: (query) => `https://music.youtube.com/search?q=${query}`,
  },
  {
    label: 'Spotify',
    probe: 'spotify://',
    searchUrl: (query) => `spotify:search:${query}`,
  },
  {
    label: 'YouTube',
    probe: 'youtube://',
    searchUrl: (query) => `youtube://results?search_query=${query}`,
  },
  {
    label: 'Apple Music',
    probe: 'music://',
    searchUrl: (query) => `music://music.apple.com/search?term=${query}`,
  },
];

const isInstalled = async (app: MusicApp): Promise<boolean> => {
  try {
    return await Linking.canOpenURL(app.probe);
  } catch {
    return false;
  }
};

const installedMusicApps = async (): Promise<MusicApp[]> => {
  const installed = await Promise.all(IOS_MUSIC_APPS.map(isInstalled));
  return IOS_MUSIC_APPS.filter((_, index) => installed[index]);
};

const asInstalledApp = (app: MusicApp): InstalledApp => ({
  label: app.label,
  packageName: app.probe,
});

export const iosMusicPlayer: MusicPlayer = {
  apps: async () => (await installedMusicApps()).map(asInstalledApp),
  play: async (query, chosen) => {
    const installed = await installedMusicApps();
    const app = chosen
      ? installed.find((candidate) => candidate.probe === chosen.packageName)
      : installed[0];
    if (!app) return { result: 'failed', app: chosen };
    try {
      await Linking.openURL(app.searchUrl(encodeURIComponent(query)));
      return { result: 'opened-search', app: asInstalledApp(app) };
    } catch {
      return { result: 'failed', app: asInstalledApp(app) };
    }
  },
};
