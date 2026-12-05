const GOOGLE_TRANSLATE_HOST = /^translate\.google\.[a-z.]+$/;
const GOOGLE_NEWS_HOST = /^news\.google\.[a-z.]+$/;

export const isGoogleUtilityPage = (url: string): boolean => {
  try {
    const { hostname, pathname } = new URL(url);
    const host = hostname.toLowerCase();
    if (GOOGLE_TRANSLATE_HOST.test(host)) return true;
    return GOOGLE_NEWS_HOST.test(host) && pathname === '/';
  } catch {
    return false;
  }
};
