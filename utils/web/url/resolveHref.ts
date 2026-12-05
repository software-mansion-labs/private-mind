const ABSOLUTE_HTTP = /^https?:\/\//i;
const OTHER_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const ORIGIN = /^(https?:)\/\/[^/?#]+/i;

const dropFragment = (url: string): string => url.replace(/#.*$/, '');

const normalizeSegments = (path: string): string => {
  const out: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '.') continue;
    if (segment === '..') out.pop();
    else out.push(segment);
  }
  const joined = out.join('/');
  const kept = joined.startsWith('/') ? joined : `/${joined}`;
  return /\/\.{1,2}$/.test(path) && !kept.endsWith('/') ? `${kept}/` : kept;
};

export const resolveHref = (href: string, pageUrl: string): string | null => {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (ABSOLUTE_HTTP.test(trimmed)) return dropFragment(trimmed);
  const origin = pageUrl.match(ORIGIN);
  if (!origin) return null;
  if (trimmed.startsWith('//')) return dropFragment(`${origin[1]}${trimmed}`);
  if (OTHER_SCHEME.test(trimmed)) return null;
  const [pathPart, ...rest] = trimmed.split(/(?=[?#])/);
  const suffix = dropFragment(rest.join(''));
  if (trimmed.startsWith('/')) {
    return `${origin[0]}${normalizeSegments(pathPart!)}${suffix}`;
  }
  if (!pathPart) {
    const pagePath = pageUrl.slice(origin[0].length).replace(/[?#].*$/, '');
    return `${origin[0]}${pagePath || '/'}${suffix}`;
  }
  const pagePath = pageUrl.slice(origin[0].length).replace(/[?#].*$/, '');
  const directory = pagePath.slice(0, pagePath.lastIndexOf('/') + 1) || '/';
  return `${origin[0]}${normalizeSegments(`${directory}${pathPart}`)}${suffix}`;
};
