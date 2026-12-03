export const versionLabel = (appVersion: string, build?: string): string =>
  build ? `${appVersion} (${build})` : appVersion;

const SHORT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: 'numeric',
  month: 'short',
};

export const shortDate = (iso: string): string => {
  const time = Date.parse(iso);
  return Number.isNaN(time)
    ? ''
    : new Date(time).toLocaleDateString('en-GB', SHORT_DATE_OPTIONS);
};
