import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';
import {
  hasClockApp,
  setClockAlarm,
  setClockTimer,
} from '../../modules/clock-intents';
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

const mapUrlFor = (place: string): string => {
  const query = encodeURIComponent(place);
  return Platform.OS === 'ios'
    ? `https://maps.apple.com/?q=${query}`
    : `geo:0,0?q=${query}`;
};

export const deviceActions = (): ActionToolDeps => ({
  copyText: async (text) => {
    await Clipboard.setStringAsync(text);
  },
  openUrl: openInBrowser,
  openMap: (place) => openWithSystem(mapUrlFor(place)),
  clock: hasClockApp()
    ? { setTimer: setClockTimer, setAlarm: setClockAlarm }
    : undefined,
});
