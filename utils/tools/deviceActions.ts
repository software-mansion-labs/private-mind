import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';
import {
  dismissClockAlarm,
  hasClockApp,
  setClockAlarm,
  setClockTimer,
} from '../../modules/clock-intents';
import {
  forgetAlarmSet,
  lastAlarmSet,
  rememberAlarmSet,
} from './alarmsSetHere';
import {
  canOpenUris,
  openUri,
  type LaunchOutcome,
} from '../../modules/phone-controls';
import type { ActionToolDeps } from './actionTools';

const openInBrowser = async (url: string): Promise<boolean> => {
  try {
    await WebBrowser.openBrowserAsync(url);
    return true;
  } catch {
    return false;
  }
};

const openWithSystem = async (url: string): Promise<boolean> => {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
};

const openMapUrl = async (url: string): Promise<LaunchOutcome> => {
  if (Platform.OS === 'android' && canOpenUris()) return openUri(url);
  return (await openWithSystem(url)) ? 'launched' : 'failed';
};

const mapUrlFor = (place: string): string => {
  const query = encodeURIComponent(place);
  return Platform.OS === 'ios'
    ? `https://maps.apple.com/?q=${query}`
    : `geo:0,0?q=${query}`;
};

const IPHONE_CLOCK = {
  clockName: 'Private Mind',
  removalFailsOnlyWithoutAnAlarm: true,
  noClockReason:
    'Alarms and timers from Private Mind need iOS 26 or newer, and this iPhone runs an older version, so nothing was set. Say so in one sentence and suggest setting it in the Clock app.',
};

export const deviceActions = (): ActionToolDeps => ({
  copyText: async (text) => {
    await Clipboard.setStringAsync(text);
  },
  openUrl: openInBrowser,
  openMap: (place) => openMapUrl(mapUrlFor(place)),
  clock: hasClockApp()
    ? {
        setTimer: setClockTimer,
        setAlarm: async (hour, minute, label) => {
          const set = await setClockAlarm(hour, minute, label);
          if (set) rememberAlarmSet({ hour, minute });
          return set;
        },
        dismissAlarm: async (hour, minute) => {
          const dismissed = await dismissClockAlarm(hour, minute);
          if (dismissed) forgetAlarmSet({ hour, minute });
          return dismissed;
        },
        lastAlarmSet,
      }
    : undefined,
  ...(Platform.OS === 'ios' ? IPHONE_CLOCK : {}),
});
