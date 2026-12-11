import { Platform } from 'react-native';
import {
  canOpenApps,
  canPlayMusic,
  hasFlashlight,
  launchableApps,
  musicApps,
  openApp,
  playMusic,
  setFlashlight,
} from '../../modules/phone-controls';
import { iosMusicPlayer } from './iosMusic';
import type { MusicPlayer, PhoneControlDeps } from './phoneTools';

const androidMusicPlayer: MusicPlayer = {
  apps: async () => musicApps(),
  play: async (query, app) => ({
    result: await playMusic(query, app?.packageName),
    app,
  }),
};

export const devicePhoneControls = (): PhoneControlDeps | undefined => {
  if (Platform.OS === 'ios') return { music: iosMusicPlayer };
  return canOpenApps()
    ? {
        music: canPlayMusic() ? androidMusicPlayer : undefined,
        setFlashlight: hasFlashlight() ? setFlashlight : undefined,
        apps: { list: launchableApps, open: openApp },
      }
    : undefined;
};
