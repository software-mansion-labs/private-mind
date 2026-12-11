import Toast from 'react-native-toast-message';
import {
  SITE_PERMISSION_GUARD_JS,
  handleSitePermissionMessage,
  parseSitePermissionRequest,
  resetAnnouncedSitePermissions,
  sitePermissionNotice,
} from '../utils/web/sitePermissions';
import {
  addressToUrl,
  isBrowsableUrl,
  isGoogleSignInPage,
} from '../utils/web/browserAddress';

jest.mock('react-native-toast-message', () => ({ show: jest.fn() }));

const runGuardInPage = () => {
  const posted: string[] = [];
  const geolocation = {
    getCurrentPosition: jest.fn(),
    watchPosition: jest.fn(),
  };
  const mediaDevices = { getUserMedia: jest.fn(), getDisplayMedia: jest.fn() };
  const Notification = { requestPermission: jest.fn() };
  const clipboard = { readText: jest.fn(), read: jest.fn() };
  const window: Record<string, unknown> = {
    ReactNativeWebView: { postMessage: (data: string) => posted.push(data) },
    Notification,
  };
  const navigator = { geolocation, mediaDevices, clipboard };
  // eslint-disable-next-line no-new-func
  new Function('window', 'navigator', 'DOMException', SITE_PERMISSION_GUARD_JS)(
    window,
    navigator,
    class extends Error {}
  );
  return { posted, navigator, Notification, window };
};

const permissionsPosted = (posted: string[]) =>
  posted.map((raw) => JSON.parse(raw).permission);

describe('site permission guard', () => {
  beforeEach(() => {
    resetAnnouncedSitePermissions();
    jest.clearAllMocks();
  });

  it('refuses a location request and tells the app the page asked', async () => {
    const { posted, navigator } = runGuardInPage();
    const error = jest.fn();
    navigator.geolocation.getCurrentPosition(jest.fn(), error);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 1 }));
    expect(permissionsPosted(posted)).toEqual(['location']);
  });

  it('refuses camera, microphone, notifications and clipboard', async () => {
    const { posted, navigator, Notification } = runGuardInPage();
    await expect(
      navigator.mediaDevices.getUserMedia({ video: true })
    ).rejects.toBeDefined();
    await expect(
      navigator.mediaDevices.getUserMedia({ audio: true })
    ).rejects.toBeDefined();
    await expect(Notification.requestPermission()).resolves.toBe('denied');
    await expect(navigator.clipboard.readText()).rejects.toBeDefined();
    expect(permissionsPosted(posted)).toEqual([
      'camera',
      'microphone',
      'notifications',
      'clipboard',
    ]);
  });

  it('names the site from the web view address, not from what the page claims', () => {
    const request = parseSitePermissionRequest(
      JSON.stringify({
        type: 'pm-site-permission',
        permission: 'location',
        host: 'bank.example',
      }),
      'https://www.maps-ads.example/page'
    );
    expect(request).toEqual({
      permission: 'location',
      host: 'maps-ads.example',
    });
    expect(sitePermissionNotice(request!.host, [request!.permission])).toBe(
      'maps-ads.example asked for your location. Private Mind didn’t allow it.'
    );
  });

  it('ignores messages that are not permission requests', () => {
    expect(
      parseSitePermissionRequest('{"type":"page-render"}', 'https://a.example')
    ).toBeNull();
    expect(
      parseSitePermissionRequest(
        '{"type":"pm-site-permission","permission":"contacts"}',
        'https://a.example'
      )
    ).toBeNull();
  });

  it('gathers requests that arrive together into one note per site', () => {
    jest.useFakeTimers();
    const ask = (permission: string, url: string) =>
      handleSitePermissionMessage(
        JSON.stringify({ type: 'pm-site-permission', permission }),
        url
      );
    expect(ask('location', 'https://a.example/x')).toBe(true);
    ask('camera', 'https://a.example/x');
    ask('notifications', 'https://a.example/x');
    jest.runAllTimers();
    expect(Toast.show).toHaveBeenCalledTimes(1);
    expect(Toast.show).toHaveBeenCalledWith({
      type: 'defaultToast',
      text1:
        'a.example asked for your location, your camera and to send notifications. Private Mind didn’t allow it.',
    });
    jest.useRealTimers();
  });

  it('does not repeat a note for the same site and permission until the user signs out', () => {
    jest.useFakeTimers();
    const raw = '{"type":"pm-site-permission","permission":"location"}';
    handleSitePermissionMessage(raw, 'https://a.example/x');
    jest.runAllTimers();
    handleSitePermissionMessage(raw, 'https://a.example/y');
    jest.runAllTimers();
    expect(Toast.show).toHaveBeenCalledTimes(1);
    resetAnnouncedSitePermissions();
    handleSitePermissionMessage(raw, 'https://a.example/x');
    jest.runAllTimers();
    expect(Toast.show).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});

describe('in-app browser address', () => {
  it('opens addresses, adds https to bare hosts and searches anything else', () => {
    expect(addressToUrl('https://github.com/login')).toBe(
      'https://github.com/login'
    );
    expect(addressToUrl(' github.com/software-mansion ')).toBe(
      'https://github.com/software-mansion'
    );
    expect(addressToUrl('private mind github')).toBe(
      'https://duckduckgo.com/?q=private%20mind%20github'
    );
    expect(addressToUrl('   ')).toBeNull();
  });

  it('stays on web pages only', () => {
    expect(isBrowsableUrl('https://github.com')).toBe(true);
    expect(isBrowsableUrl('intent://scan#Intent;end')).toBe(false);
    expect(isBrowsableUrl('tel:123')).toBe(false);
  });

  it('recognises the Google sign-in page that refuses embedded browsers', () => {
    expect(
      isGoogleSignInPage('https://accounts.google.com/v3/signin/identifier')
    ).toBe(true);
    expect(isGoogleSignInPage('https://github.com/login')).toBe(false);
  });
});
