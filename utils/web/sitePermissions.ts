import Toast from 'react-native-toast-message';

export type SitePermission =
  'location' | 'camera' | 'microphone' | 'notifications' | 'clipboard';

export interface SitePermissionRequest {
  permission: SitePermission;
  host: string;
}

const MESSAGE_TYPE = 'pm-site-permission';

const PERMISSION_NAMES: Record<SitePermission, string> = {
  location: 'your location',
  camera: 'your camera',
  microphone: 'your microphone',
  notifications: 'to send notifications',
  clipboard: 'your clipboard',
};

export const SITE_PERMISSION_GUARD_JS = `(function () {
  if (window.__pmSitePermissionGuard) return;
  window.__pmSitePermissionGuard = true;
  var post = function (permission) {
    try {
      window.ReactNativeWebView.postMessage(
        JSON.stringify({ type: '${MESSAGE_TYPE}', permission: permission })
      );
    } catch (e) {}
  };
  var refused = function () {
    try { return new DOMException('Permission denied', 'NotAllowedError'); }
    catch (e) { return new Error('Permission denied'); }
  };
  var replace = function (target, name, value) {
    if (!target) return;
    try {
      Object.defineProperty(target, name, { value: value, configurable: true, writable: true });
    } catch (e) {
      try { target[name] = value; } catch (ignored) {}
    }
  };
  var geolocationDenied = { code: 1, message: 'User denied Geolocation', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
  var denyPosition = function (success, error) {
    post('location');
    if (typeof error === 'function') setTimeout(function () { error(geolocationDenied); }, 0);
    return 0;
  };
  replace(navigator.geolocation, 'getCurrentPosition', denyPosition);
  replace(navigator.geolocation, 'watchPosition', denyPosition);
  replace(navigator.mediaDevices, 'getUserMedia', function (constraints) {
    post(constraints && constraints.video ? 'camera' : 'microphone');
    return Promise.reject(refused());
  });
  replace(navigator.mediaDevices, 'getDisplayMedia', function () {
    post('camera');
    return Promise.reject(refused());
  });
  replace(window.Notification, 'requestPermission', function (callback) {
    post('notifications');
    if (typeof callback === 'function') callback('denied');
    return Promise.resolve('denied');
  });
  replace(navigator.clipboard, 'readText', function () {
    post('clipboard');
    return Promise.reject(refused());
  });
  replace(navigator.clipboard, 'read', function () {
    post('clipboard');
    return Promise.reject(refused());
  });
})();
true;`;

const hostOf = (url: string | undefined): string => {
  const match = /^https?:\/\/([^/?#:]+)/i.exec(url ?? '');
  return match ? match[1].replace(/^www\./i, '').toLowerCase() : '';
};

const isSitePermission = (value: unknown): value is SitePermission =>
  typeof value === 'string' && value in PERMISSION_NAMES;

export const parseSitePermissionRequest = (
  raw: string,
  pageUrl: string | undefined
): SitePermissionRequest | null => {
  if (!raw.includes(MESSAGE_TYPE)) return null;
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof message !== 'object' || message === null) return null;
  const { type, permission } = message as Record<string, unknown>;
  if (type !== MESSAGE_TYPE || !isSitePermission(permission)) return null;
  return { permission, host: hostOf(pageUrl) || 'A website' };
};

const NOTICE_GATHER_MS = 400;

const spokenList = (items: string[]): string =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

export const sitePermissionNotice = (
  host: string,
  permissions: SitePermission[]
): string =>
  `${host} asked for ${spokenList(permissions.map((permission) => PERMISSION_NAMES[permission]))}. Private Mind didn’t allow it.`;

const shownThisSession = new Set<string>();
const waiting = new Map<string, SitePermission[]>();
let gatherTimer: ReturnType<typeof setTimeout> | null = null;

const showWaitingNotices = (): void => {
  gatherTimer = null;
  const text = [...waiting]
    .map(([host, permissions]) => sitePermissionNotice(host, permissions))
    .join('\n');
  waiting.clear();
  if (text) Toast.show({ type: 'defaultToast', text1: text });
};

export const announceSitePermission = ({
  host,
  permission,
}: SitePermissionRequest): void => {
  const key = `${host}|${permission}`;
  if (shownThisSession.has(key)) return;
  shownThisSession.add(key);
  waiting.set(host, [...(waiting.get(host) ?? []), permission]);
  gatherTimer ??= setTimeout(showWaitingNotices, NOTICE_GATHER_MS);
};

export const handleSitePermissionMessage = (
  raw: string,
  pageUrl: string | undefined
): boolean => {
  const request = parseSitePermissionRequest(raw, pageUrl);
  if (!request) return false;
  announceSitePermission(request);
  return true;
};

export const resetAnnouncedSitePermissions = (): void => {
  shownThisSession.clear();
  waiting.clear();
  if (gatherTimer) clearTimeout(gatherTimer);
  gatherTimer = null;
};
