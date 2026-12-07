import {
  canOpenApps,
  canPlayMusic,
  hasFlashlight,
  launchableApps,
  openApp,
  playMusic,
  setFlashlight,
} from '../../modules/phone-controls';
import type { PhoneControlDeps } from './phoneTools';

export const devicePhoneControls = (): PhoneControlDeps | undefined =>
  canOpenApps()
    ? {
        playMusic: canPlayMusic() ? playMusic : undefined,
        setFlashlight: hasFlashlight() ? setFlashlight : undefined,
        apps: { list: launchableApps, open: openApp },
      }
    : undefined;
