import type { PageLink, WebSearchResult } from '../types';
import type { AgentPage } from './agentPage';
import { extractQueryTerms, foldForMatching } from '../../queryTerms';

export type FetchText = (
  url: string,
  accept: string,
  signal?: AbortSignal
) => Promise<string>;

const API = 'https://api.github.com';
const WEB = 'https://github.com';
const RAW = 'https://raw.githubusercontent.com';
const API_ACCEPT = 'application/vnd.github+json';
const LIST_SIZE = 25;
const BODY_MAX_CHARS = 6000;
const README_MAX_CHARS = 5000;
const FILES_SHOWN = 40;

const RESERVED_OWNERS = new Set([
  'about',
  'apps',
  'collections',
  'contact',
  'customer-stories',
  'enterprise',
  'events',
  'explore',
  'features',
  'login',
  'marketplace',
  'new',
  'notifications',
  'orgs',
  'pricing',
  'search',
  'settings',
  'signup',
  'site',
  'sponsors',
  'topics',
  'trending',
]);

type Route =
  | { kind: 'repo'; repo: string }
  | { kind: 'pulls'; repo: string; state: string }
  | { kind: 'issues'; repo: string; state: string }
  | { kind: 'pull'; repo: string; number: number }
  | { kind: 'issue'; repo: string; number: number }
  | { kind: 'releases'; repo: string; latest: boolean }
  | { kind: 'commits'; repo: string; ref?: string }
  | { kind: 'file'; repo: string; ref: string; path: string }
  | { kind: 'tree'; repo: string; ref: string; path: string };

const GITHUB_URL =
  /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(\/[^?#]*)?(?:\?([^#]*))?(?:#.*)?$/i;

const stateFrom = (query: string | undefined): string => {
  const decoded = decodeURIComponent((query ?? '').replace(/\+/g, ' '));
  if (/is:merged/i.test(decoded)) return 'merged';
  if (/is:closed|state=closed/i.test(decoded)) return 'closed';
  return 'open';
};

export const githubRouteOf = (url: string): Route | null => {
  const match = url.match(GITHUB_URL);
  if (!match) return null;
  const [, owner, name, rawPath = '', query] = match;
  if (RESERVED_OWNERS.has(owner!.toLowerCase())) return null;
  const repo = `${owner}/${name}`;
  const parts = rawPath.split('/').filter(Boolean);
  const [section, ...rest] = parts;
  if (!section) return { kind: 'repo', repo };
  if (section === 'pulls')
    return { kind: 'pulls', repo, state: stateFrom(query) };
  if (section === 'issues' && rest.length === 0) {
    return { kind: 'issues', repo, state: stateFrom(query) };
  }
  if (
    (section === 'pull' || section === 'issues') &&
    /^\d+$/.test(rest[0] ?? '')
  ) {
    return {
      kind: section === 'pull' ? 'pull' : 'issue',
      repo,
      number: Number(rest[0]),
    };
  }
  if (section === 'releases') {
    return { kind: 'releases', repo, latest: rest[0] === 'latest' };
  }
  if (section === 'commits' || section === 'commit') {
    return { kind: 'commits', repo, ref: rest[0] };
  }
  if (section === 'blob' && rest.length >= 2) {
    return { kind: 'file', repo, ref: rest[0]!, path: rest.slice(1).join('/') };
  }
  if (section === 'tree' && rest.length >= 1) {
    return { kind: 'tree', repo, ref: rest[0]!, path: rest.slice(1).join('/') };
  }
  return null;
};

type Json = Record<string, unknown>;

const str = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);
const day = (value: unknown): string => str(value).slice(0, 10);
const loginOf = (value: unknown): string => str((value as Json | null)?.login);
const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max)}\n…(truncated)` : text;

const API_CACHE_TTL_MS = 10 * 60 * 1000;
const API_CACHE_MAX_ENTRIES = 200;
const apiCache = new Map<string, { at: number; body: string }>();

export const clearGithubApiCache = (): void => apiCache.clear();

const cachedApiBody = async (
  fetchText: FetchText,
  url: string,
  signal?: AbortSignal
): Promise<string> => {
  const hit = apiCache.get(url);
  if (hit && Date.now() - hit.at < API_CACHE_TTL_MS) return hit.body;
  const body = await fetchText(url, API_ACCEPT, signal);
  apiCache.delete(url);
  apiCache.set(url, { at: Date.now(), body });
  if (apiCache.size > API_CACHE_MAX_ENTRIES) {
    apiCache.delete(apiCache.keys().next().value!);
  }
  return body;
};

const getJson = async <T>(
  fetchText: FetchText,
  path: string,
  signal?: AbortSignal
): Promise<T> =>
  JSON.parse(await cachedApiBody(fetchText, `${API}${path}`, signal)) as T;

const page = (
  url: string,
  title: string,
  text: string,
  links: PageLink[]
): AgentPage => ({ url, title, text, links, via: 'api' });

const repoLinks = (repo: string): PageLink[] => [
  { url: `${WEB}/${repo}/pulls`, text: 'Open pull requests' },
  { url: `${WEB}/${repo}/issues`, text: 'Open issues' },
  { url: `${WEB}/${repo}/releases`, text: 'Releases' },
  { url: `${WEB}/${repo}/commits`, text: 'Recent commits' },
  {
    url: `${WEB}/${repo}/pulls?q=is%3Apr+is%3Aclosed`,
    text: 'Closed pull requests',
  },
];

const commitLine = (commit: Json): string => {
  const detail = commit.commit as Json;
  const author = detail.author as Json;
  return `${str(commit.sha).slice(0, 7)} on ${day(author.date)} by ${str(author.name)}: ${str(detail.message).split('\n')[0]}`;
};

const openCount = async (
  repo: string,
  kind: 'pr' | 'issue',
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<number | null> => {
  const found = await getJson<{ total_count?: number }>(
    fetchText,
    `/search/issues?q=${encodeURIComponent(`repo:${repo} is:${kind} is:open`)}&per_page=1`,
    signal
  ).catch(() => null);
  return typeof found?.total_count === 'number' ? found.total_count : null;
};

const loadRepo = async (
  repo: string,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const info = await getJson<Json>(fetchText, `/repos/${repo}`, signal);
  const branch = str(info.default_branch) || 'main';
  const [readme, contents, commits, openPulls, openIssues, newest] =
    await Promise.all([
      fetchText(
        `${RAW}/${repo}/${branch}/README.md`,
        'text/plain',
        signal
      ).catch(() => ''),
      getJson<Json[]>(
        fetchText,
        `/repos/${repo}/contents?ref=${branch}`,
        signal
      ).catch(() => [] as Json[]),
      getJson<Json[]>(
        fetchText,
        `/repos/${repo}/commits?per_page=1&sha=${branch}`,
        signal
      ).catch(() => [] as Json[]),
      openCount(repo, 'pr', fetchText, signal),
      openCount(repo, 'issue', fetchText, signal),
      getJson<Json>(fetchText, `/repos/${repo}/releases/latest`, signal).catch(
        () => null
      ),
    ]);
  const openSplit =
    openPulls !== null && openIssues !== null
      ? `open pull requests: ${openPulls}, open issues: ${openIssues}`
      : `open issues and pull requests together: ${str(info.open_issues_count)}`;
  const latest = commits[0];
  const files = contents.map((entry) => ({
    url: str(entry.html_url),
    text: `${str(entry.type) === 'dir' ? 'folder' : 'file'} ${str(entry.name)}`,
  }));
  const text = [
    `Repository ${repo}: ${str(info.description)}`,
    `Stars: ${str(info.stargazers_count)}, forks: ${str(info.forks_count)}, ${openSplit}, main language: ${str(info.language)}, default branch: ${branch}, last push: ${day(info.pushed_at)}, license: ${str((info.license as Json | null)?.spdx_id)}, homepage: ${str(info.homepage)}`,
    newest
      ? `Latest release: ${str(newest.name) || str(newest.tag_name)} (tag ${str(newest.tag_name)}), published ${day(newest.published_at)}; its notes are on the Releases link.`
      : '',
    latest ? `Latest commit on ${branch}: ${commitLine(latest)}` : '',
    readme ? `README:\n${clip(readme, README_MAX_CHARS)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  return page(`${WEB}/${repo}`, `${repo} on GitHub`, text, [
    ...repoLinks(repo),
    ...files,
  ]);
};

const mergedAt = (item: Json): unknown =>
  item.merged_at ?? (item.pull_request as Json | undefined)?.merged_at;

const listLine = (item: Json, isPull: boolean): string => {
  const labels = ((item.labels as Json[] | undefined) ?? []).map((label) =>
    str(label.name)
  );
  return [
    `#${str(item.number)} ${str(item.title)}`,
    `by ${loginOf(item.user)}`,
    `opened ${day(item.created_at)}`,
    isPull && item.draft ? 'draft' : '',
    mergedAt(item)
      ? `merged ${day(mergedAt(item))}`
      : item.closed_at
        ? `closed ${day(item.closed_at)}`
        : '',
    labels.length ? `labels: ${labels.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
};

const byMergedDate = (a: Json, b: Json): number =>
  str(mergedAt(b)).localeCompare(str(mergedAt(a)));

const listItems = async (
  repo: string,
  kind: 'pulls' | 'issues',
  state: string,
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<{ items: Json[]; total: number | null }> => {
  const qualifier = kind === 'pulls' ? 'pr' : 'issue';
  const merged = state === 'merged';
  const searched = await getJson<{ total_count?: number; items?: Json[] }>(
    fetchText,
    `/search/issues?q=${encodeURIComponent(`repo:${repo} is:${qualifier} is:${state}`)}&sort=${merged ? 'updated' : 'created'}&order=desc&per_page=${LIST_SIZE}`,
    signal
  ).catch(() => null);
  if (searched?.items) {
    return {
      items: merged ? [...searched.items].sort(byMergedDate) : searched.items,
      total: searched.total_count ?? null,
    };
  }
  const listed = await getJson<Json[]>(
    fetchText,
    `/repos/${repo}/${kind}?state=${merged ? 'closed' : state}&per_page=${LIST_SIZE}${merged ? '&sort=updated&direction=desc' : ''}`,
    signal
  );
  const items = listed
    .filter((item) => kind === 'pulls' || !item.pull_request)
    .filter((item) => !merged || mergedAt(item));
  return {
    items: merged ? items.sort(byMergedDate) : items,
    total: listed.length < LIST_SIZE ? items.length : null,
  };
};

const loadList = async (
  repo: string,
  kind: 'pulls' | 'issues',
  state: string,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const { items, total } = await listItems(
    repo,
    kind,
    state,
    fetchText,
    signal
  );
  const isPull = kind === 'pulls';
  const noun = isPull ? 'pull requests' : 'issues';
  const count =
    total === null
      ? `At least ${items.length} ${state} ${noun}`
      : `${total} ${state} ${noun}`;
  const order =
    state === 'merged' ? 'most recently merged first' : 'newest first';
  const shown =
    total !== null && total > items.length
      ? ` (newest ${items.length} shown)`
      : '';
  const text = items.length
    ? `${count} in ${repo}${shown}, ${order}:\n${items.map((item) => listLine(item, isPull)).join('\n')}`
    : `There are no ${state} ${noun} in ${repo}.`;
  const links = items.map((item) => ({
    url: str(item.html_url),
    text: `#${str(item.number)} ${str(item.title)}`,
  }));
  return page(
    `${WEB}/${repo}/${kind}`,
    `${state} ${noun} · ${repo}`,
    text,
    links
  );
};

const loadPull = async (
  repo: string,
  number: number,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const [pull, files] = await Promise.all([
    getJson<Json>(fetchText, `/repos/${repo}/pulls/${number}`, signal),
    getJson<Json[]>(
      fetchText,
      `/repos/${repo}/pulls/${number}/files?per_page=100`,
      signal
    ).catch(() => [] as Json[]),
  ]);
  const state = pull.merged_at
    ? `merged ${day(pull.merged_at)}`
    : `${str(pull.state)}${pull.draft ? ' (draft)' : ''}`;
  const fileLines = files
    .slice(0, FILES_SHOWN)
    .map(
      (file) =>
        `${str(file.filename)} (+${str(file.additions)} −${str(file.deletions)})`
    );
  const text = [
    `Pull request #${number} in ${repo}: ${str(pull.title)}`,
    `State: ${state}. Author: ${loginOf(pull.user)}. Opened ${day(pull.created_at)}. Branch ${str((pull.head as Json | null)?.ref)} into ${str((pull.base as Json | null)?.ref)}. ${str(pull.commits)} commits, ${str(pull.changed_files)} files changed, +${str(pull.additions)} −${str(pull.deletions)}, ${str(pull.comments)} comments, ${str(pull.review_comments)} review comments.`,
    `Description:\n${clip(str(pull.body) || '(no description)', BODY_MAX_CHARS)}`,
    fileLines.length ? `Files changed:\n${fileLines.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const links = files.slice(0, FILES_SHOWN).map((file) => ({
    url: str(file.blob_url),
    text: str(file.filename),
  }));
  return page(
    `${WEB}/${repo}/pull/${number}`,
    `PR #${number}: ${str(pull.title)}`,
    text,
    links
  );
};

const loadIssue = async (
  repo: string,
  number: number,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const issue = await getJson<Json>(
    fetchText,
    `/repos/${repo}/issues/${number}`,
    signal
  );
  const text = [
    `Issue #${number} in ${repo}: ${str(issue.title)}`,
    `State: ${str(issue.state)}. Author: ${loginOf(issue.user)}. Opened ${day(issue.created_at)}. ${str(issue.comments)} comments.`,
    `Description:\n${clip(str(issue.body) || '(no description)', BODY_MAX_CHARS)}`,
  ].join('\n\n');
  return page(
    `${WEB}/${repo}/issues/${number}`,
    `Issue #${number}: ${str(issue.title)}`,
    text,
    []
  );
};

const releaseText = (
  release: Json,
  index: number,
  notesChars: number
): string =>
  [
    `${index === 0 ? 'NEWEST: ' : ''}${str(release.name) || str(release.tag_name)} (tag ${str(release.tag_name)}), published ${day(release.published_at)}${release.prerelease ? ', pre-release' : ''}`,
    clip(str(release.body), notesChars),
  ]
    .filter(Boolean)
    .join('\n');

const loadReleases = async (
  repo: string,
  latest: boolean,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const releases = latest
    ? [await getJson<Json>(fetchText, `/repos/${repo}/releases/latest`, signal)]
    : await getJson<Json[]>(
        fetchText,
        `/repos/${repo}/releases?per_page=${RELEASES_LISTED}`,
        signal
      );
  const text = releases.length
    ? `${latest ? 'Latest release' : 'Releases, newest first'} of ${repo}:\n\n${releases.map((release, index) => releaseText(release, index, latest ? LATEST_NOTES_CHARS : LISTED_NOTES_CHARS)).join('\n\n')}`
    : `${repo} has no releases.`;
  const links = releases.map((release) => ({
    url: str(release.html_url),
    text: str(release.name) || str(release.tag_name),
  }));
  return page(
    `${WEB}/${repo}/releases${latest ? '/latest' : ''}`,
    `Releases · ${repo}`,
    text,
    links
  );
};

const loadCommits = async (
  repo: string,
  ref: string | undefined,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const commits = await getJson<Json[]>(
    fetchText,
    `/repos/${repo}/commits?per_page=${LIST_SIZE}${ref ? `&sha=${encodeURIComponent(ref)}` : ''}`,
    signal
  );
  const lines = commits.map(commitLine);
  const text = `Latest commits in ${repo}${ref ? ` on ${ref}` : ''}, newest first:\n${lines.join('\n')}`;
  const links = commits.map((commit) => ({
    url: str(commit.html_url),
    text: str((commit.commit as Json).message).split('\n')[0]!,
  }));
  return page(
    `${WEB}/${repo}/commits${ref ? `/${ref}` : ''}`,
    `Commits · ${repo}`,
    text,
    links
  );
};

const loadFile = async (
  repo: string,
  ref: string,
  path: string,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const text = await fetchText(
    `${RAW}/${repo}/${ref}/${path}`,
    'text/plain',
    signal
  );
  return page(
    `${WEB}/${repo}/blob/${ref}/${path}`,
    `${path} · ${repo}`,
    `File ${path} in ${repo} (${ref}):\n\n${text}`,
    []
  );
};

const loadTree = async (
  repo: string,
  ref: string,
  path: string,
  fetchText: FetchText,
  signal?: AbortSignal
) => {
  const entries = await getJson<Json[]>(
    fetchText,
    `/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`,
    signal
  );
  const links = entries.map((entry) => ({
    url: str(entry.html_url),
    text: `${str(entry.type) === 'dir' ? 'folder' : 'file'} ${str(entry.name)}`,
  }));
  const text = `Folder ${path || '/'} in ${repo} (${ref}) contains:\n${links.map((link) => link.text).join('\n')}`;
  return page(
    `${WEB}/${repo}/tree/${ref}/${path}`,
    `${path || repo} · ${repo}`,
    text,
    links
  );
};

export const loadGithubPage = (
  url: string,
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<AgentPage> | null => {
  const route = githubRouteOf(url);
  if (!route) return null;
  switch (route.kind) {
    case 'repo':
      return loadRepo(route.repo, fetchText, signal);
    case 'pulls':
      return loadList(route.repo, 'pulls', route.state, fetchText, signal);
    case 'issues':
      return loadList(route.repo, 'issues', route.state, fetchText, signal);
    case 'pull':
      return loadPull(route.repo, route.number, fetchText, signal);
    case 'issue':
      return loadIssue(route.repo, route.number, fetchText, signal);
    case 'releases':
      return loadReleases(route.repo, route.latest, fetchText, signal);
    case 'commits':
      return loadCommits(route.repo, route.ref, fetchText, signal);
    case 'file':
      return loadFile(route.repo, route.ref, route.path, fetchText, signal);
    case 'tree':
      return loadTree(route.repo, route.ref, route.path, fetchText, signal);
  }
};

const GITHUB_INTENT =
  /github|\brepo(?:sitor\w*)?\b|pull request|\bPR\b|\bissues?\b|\brelease\b|\bcommit/i;
const REPO_MENTION =
  /(?:github\.com\/)?(?<![\w.-])([A-Za-z0-9][\w.-]{0,38})\/([A-Za-z0-9][\w.-]{0,99})(?![\w/-])/;
const QUERY_NOISE =
  /(?<![\p{L}\p{N}])(?:github|repo\p{L}*|pull requests?|prs?|issues?|releases?|latest|newest|recent\p{L}*|open|closed|merged|commits?|code|source|app|files?|change[sd]?|main|branch|wydani\p{L}*|najnowsz\p{L}*|otwart\p{L}*|zgłoszeni\p{L}*|plik\p{L}*|co|nowego|jakie|what|which|does|did|the|in|on|of|na|w)(?![\p{L}\p{N}])/giu;
const SITE_RESULTS_MAX = 3;
const RELEASES_LISTED = 3;
const LISTED_NOTES_CHARS = 450;
const LATEST_NOTES_CHARS = 1800;
const REPO_SEARCH_POOL = 10;
const NUMBERED_PULL = /(?:pull request|\bPR|merge request)\s*#?\s*(\d{1,6})\b/i;
const NUMBERED_ISSUE = /\b(?:issue|zgłoszeni\w*)\s*#?\s*(\d{1,6})\b/i;

const numberedEntries = (repo: string, query: string): WebSearchResult[] => {
  const pull = query.match(NUMBERED_PULL);
  const issue = query.match(NUMBERED_ISSUE);
  return [
    ...(pull
      ? [
          {
            title: `Pull request #${pull[1]} · ${repo}`,
            url: `${WEB}/${repo}/pull/${pull[1]}`,
            snippet: 'Title, description, state and the files it changes.',
          },
        ]
      : []),
    ...(issue
      ? [
          {
            title: `Issue #${issue[1]} · ${repo}`,
            url: `${WEB}/${repo}/issues/${issue[1]}`,
            snippet: 'Title, description and state.',
          },
        ]
      : []),
  ];
};

const RELEASE_INTENT =
  /(?<![\p{L}\p{N}])(?:releases?|version\p{L}*|changelog|what'?s new|co nowego|wydani\p{L}*|wersj\p{L}*|nowości|neuerungen|was ist neu|रिलीज़|संस्करण)(?![\p{L}\p{N}])/iu;

const MERGED_INTENT = /merged|scalon\p{L}*|zmergowan\p{L}*|gemerged/iu;
const CLOSED_INTENT = /closed|zamknię\p{L}*|geschlossen/iu;

const stateEntries = (repo: string, asked: string): WebSearchResult[] => [
  ...(RELEASE_INTENT.test(asked)
    ? [
        {
          title: `Releases · ${repo}`,
          url: `${WEB}/${repo}/releases`,
          snippet: 'Published releases, newest first, with their notes.',
        },
      ]
    : []),
  ...(MERGED_INTENT.test(asked)
    ? [
        {
          title: `Recently merged pull requests · ${repo}`,
          url: `${WEB}/${repo}/pulls?q=is%3Apr+is%3Amerged`,
          snippet: 'Merged pull requests, most recently merged first.',
        },
      ]
    : []),
  ...(CLOSED_INTENT.test(asked) && !MERGED_INTENT.test(asked)
    ? [
        {
          title: `Closed issues · ${repo}`,
          url: `${WEB}/${repo}/issues?q=is%3Aissue+is%3Aclosed`,
          snippet: 'Closed issues, newest first.',
        },
      ]
    : []),
];

const repoEntries = (repo: string, description: string): WebSearchResult[] => [
  {
    title: `${repo} — GitHub repository`,
    url: `${WEB}/${repo}`,
    snippet:
      description ||
      'Repository page with README, files, stars and links to pull requests, issues and releases.',
  },
  {
    title: `Pull requests · ${repo}`,
    url: `${WEB}/${repo}/pulls`,
    snippet: 'Open pull requests, newest first.',
  },
  {
    title: `Issues · ${repo}`,
    url: `${WEB}/${repo}/issues`,
    snippet: 'Open issues, newest first.',
  },
  {
    title: `Releases · ${repo}`,
    url: `${WEB}/${repo}/releases`,
    snippet: 'Published releases with notes.',
  },
];

export const mentionedRepo = (text: string): string | null => {
  const match = text.match(REPO_MENTION);
  if (!match) return null;
  const [, owner, name] = match;
  if (RESERVED_OWNERS.has(owner!.toLowerCase()) || /^\d+$/.test(owner!)) {
    return null;
  }
  return `${owner}/${name!.replace(/\.git$/, '')}`;
};

const repoTermsOf = (query: string): string[] =>
  [
    ...extractQueryTerms(foldForMatching(query.replace(QUERY_NOISE, ' '))),
  ].filter((term) => !/^\d+$/.test(term));

const nameMatch = (item: Json, terms: string[]): number => {
  const name = foldForMatching(str(item.full_name));
  return terms.filter((term) => name.includes(term)).length / terms.length;
};

const isCopy = (item: Json): boolean =>
  !!item.fork || /\b(?:mirror|copy of|fork of)\b/i.test(str(item.description));

const rankRepositories = (items: Json[], terms: string[]): Json[] =>
  items
    .map((item) => ({
      item,
      score:
        nameMatch(item, terms) * 10 -
        (isCopy(item) ? 5 : 0) +
        Math.log10(1 + Number(item.stargazers_count ?? 0)),
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);

export const githubSiteResults = async (
  query: string,
  fetchText: FetchText,
  signal?: AbortSignal,
  context = ''
): Promise<WebSearchResult[]> => {
  const asked = `${query} ${context}`;
  const repo = mentionedRepo(query) ?? mentionedRepo(context);
  if (repo) {
    return [
      ...numberedEntries(repo, asked),
      ...stateEntries(repo, asked),
      ...repoEntries(repo, ''),
    ];
  }
  if (!GITHUB_INTENT.test(asked)) return [];
  const terms = repoTermsOf(query);
  if (terms.length === 0) return [];
  const searches = [
    ...new Set([
      terms.join(' '),
      terms.slice(0, 2).join(' '),
      terms.slice(-2).join(' '),
    ]),
  ];
  const found = await Promise.all(
    searches.map((search) =>
      getJson<{ items?: Json[] }>(
        fetchText,
        `/search/repositories?q=${encodeURIComponent(search)}&per_page=${REPO_SEARCH_POOL}`,
        signal
      ).catch(() => ({ items: [] as Json[] }))
    )
  );
  const candidates = new Map<string, Json>();
  for (const item of found.flatMap((result) => result.items ?? [])) {
    candidates.set(str(item.full_name), item);
  }
  const repos = rankRepositories([...candidates.values()], terms).slice(
    0,
    SITE_RESULTS_MAX
  );
  if (repos.length === 0) return [];
  const [best, ...rest] = repos;
  const bestRepo = str(best!.full_name);
  return [
    ...numberedEntries(bestRepo, asked),
    ...stateEntries(bestRepo, asked),
    ...repoEntries(bestRepo, str(best!.description)).slice(0, 2),
    ...rest.map((item) => ({
      title: `${str(item.full_name)} — GitHub repository`,
      url: str(item.html_url),
      snippet: str(item.description),
    })),
  ];
};
