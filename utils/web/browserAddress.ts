const WEB_SCHEME = /^https?:\/\//i;
const LOOKS_LIKE_HOST = /^[^\s/]+\.[a-z]{2,}(?:[/:?#]\S*)?$/i;
const SEARCH_URL = 'https://duckduckgo.com/?q=';
const GOOGLE_SIGN_IN_HOSTS = new Set(['accounts.google.com']);

export const addressToUrl = (input: string): string | null => {
  const address = input.trim();
  if (!address) return null;
  if (WEB_SCHEME.test(address)) return address;
  if (LOOKS_LIKE_HOST.test(address)) return `https://${address}`;
  return `${SEARCH_URL}${encodeURIComponent(address)}`;
};

export const isBrowsableUrl = (url: string): boolean =>
  WEB_SCHEME.test(url) || url === 'about:blank';

export const displayHostOf = (url: string): string => {
  const match = /^https?:\/\/([^/?#:]+)/i.exec(url);
  return match ? match[1].replace(/^www\./i, '') : '';
};

export const isGoogleSignInPage = (url: string): boolean => {
  const match = /^https?:\/\/([^/?#:]+)/i.exec(url);
  return !!match && GOOGLE_SIGN_IN_HOSTS.has(match[1].toLowerCase());
};
