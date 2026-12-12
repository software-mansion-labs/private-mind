import type {
  ExtractedArticle,
  PageLink,
  StructuredProduct,
  StructuredProductItem,
} from '../types';
import {
  URL_FETCH_ACCEPTED_CONTENT_TYPE,
  URL_FETCH_MAX_BYTES,
  URL_FETCH_TIMEOUT_MS,
  URL_FETCH_USER_AGENT,
  URL_PARSE_MAX_CHARS,
  WEB_CONTENT_MIN_CHARS,
  WEB_PAGE_LINKS_MAX,
  WEB_PRODUCT_LIST_MAX_ITEMS,
  WEB_PRODUCT_VARIANTS_MAX,
  WEB_PAGE_LINK_TEXT_MAX_CHARS,
} from '../../../constants/web';
import { hostname } from '../hostname';
import {
  assertPublicHttpUrl,
  fetchTextWithLimit,
} from '../security/outboundFetch';
import { sanitizeUntrustedText } from '../security/untrustedContent';
import {
  elementSlices,
  openTags,
  rawTextContents,
  removeElements,
  scanTags,
  stripTags,
} from './htmlScan';
import { resolveHref } from './resolveHref';

const fromCodePoint = (code: number): string => {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
};

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  iexcl: '¡',
  cent: '¢',
  pound: '£',
  curren: '¤',
  yen: '¥',
  brvbar: '¦',
  sect: '§',
  uml: '¨',
  copy: '©',
  ordf: 'ª',
  laquo: '«',
  not: '¬',
  reg: '®',
  macr: '¯',
  deg: '°',
  plusmn: '±',
  sup2: '²',
  sup3: '³',
  acute: '´',
  micro: 'µ',
  para: '¶',
  middot: '·',
  cedil: '¸',
  sup1: '¹',
  ordm: 'º',
  raquo: '»',
  frac14: '¼',
  frac12: '½',
  frac34: '¾',
  iquest: '¿',
  Agrave: 'À',
  Aacute: 'Á',
  Acirc: 'Â',
  Atilde: 'Ã',
  Auml: 'Ä',
  Aring: 'Å',
  AElig: 'Æ',
  Ccedil: 'Ç',
  Egrave: 'È',
  Eacute: 'É',
  Ecirc: 'Ê',
  Euml: 'Ë',
  Igrave: 'Ì',
  Iacute: 'Í',
  Icirc: 'Î',
  Iuml: 'Ï',
  ETH: 'Ð',
  Ntilde: 'Ñ',
  Ograve: 'Ò',
  Oacute: 'Ó',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Ouml: 'Ö',
  times: '×',
  Oslash: 'Ø',
  Ugrave: 'Ù',
  Uacute: 'Ú',
  Ucirc: 'Û',
  Uuml: 'Ü',
  Yacute: 'Ý',
  THORN: 'Þ',
  szlig: 'ß',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  aring: 'å',
  aelig: 'æ',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  eth: 'ð',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  divide: '÷',
  oslash: 'ø',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  yacute: 'ý',
  thorn: 'þ',
  yuml: 'ÿ',
  OElig: 'Œ',
  oelig: 'œ',
  Scaron: 'Š',
  scaron: 'š',
  Yuml: 'Ÿ',
  fnof: 'ƒ',
  circ: 'ˆ',
  tilde: '˜',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  dagger: '†',
  Dagger: '‡',
  bull: '•',
  hellip: '…',
  permil: '‰',
  prime: '′',
  Prime: '″',
  lsaquo: '‹',
  rsaquo: '›',
  euro: '€',
  trade: '™',
  larr: '←',
  uarr: '↑',
  rarr: '→',
  darr: '↓',
  harr: '↔',
  minus: '−',
  ne: '≠',
  le: '≤',
  ge: '≥',
  infin: '∞',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
};

const NAMED_ENTITY = /&([a-zA-Z][a-zA-Z0-9]{1,7});/g;

const decodeEntities = (text: string): string =>
  text
    .replace(NAMED_ENTITY, (match, name: string) =>
      name === 'amp' ? match : (NAMED_ENTITIES[name] ?? match)
    )
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, '&');

const META_ATTR_PATTERN =
  /\b(property|name)\s*=\s*["']([^"']+)["']|\bcontent\s*=\s*["']([^"']*)["']/gi;

const extractMetaTags = (html: string): Map<string, string> => {
  const tags = new Map<string, string>();
  for (const tag of openTags(html, 'meta')) {
    let key: string | undefined;
    let content: string | undefined;
    for (const attr of tag.matchAll(META_ATTR_PATTERN)) {
      if (attr[2] !== undefined) key = attr[2].toLowerCase();
      else content = attr[3];
    }
    if (key !== undefined && content !== undefined && !tags.has(key)) {
      tags.set(key, content);
    }
  }
  return tags;
};

const extractTitle = (
  html: string,
  metaTags: Map<string, string>
): string | undefined => {
  const og = metaTags.get('og:title');
  if (og) return singleLine(decodeEntities(og));
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return title?.[1] ? singleLine(decodeEntities(title[1])) : undefined;
};

const singleLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

const HEADLINE_TAIL_MIN_SHARE = 0.2;

const visibleTextLength = (html: string): number =>
  stripTags(html).replace(/\s+/g, ' ').trim().length;

const cutFromHeadline = (body: string): string => {
  const headline = body.search(/<h1\b/i);
  if (headline < 0) return body;
  const tail = body.slice(headline);
  return visibleTextLength(tail) >=
    visibleTextLength(body) * HEADLINE_TAIL_MIN_SHARE
    ? tail
    : body;
};

const ROLE_MAIN = /\brole=["']?main\b/i;

const fromRoleMain = (html: string): string | undefined => {
  const landmark = scanTags(html).find(
    (tag) => !tag.closing && ROLE_MAIN.test(html.slice(tag.start, tag.end))
  );
  return landmark ? html.slice(landmark.start) : undefined;
};

const isolateMainContent = (html: string): string => {
  const articles = elementSlices(html, 'article');
  if (articles.length === 1) return articles[0]!;
  const main = elementSlices(html, 'main')[0];
  if (main) return main;
  const roleMain = fromRoleMain(html);
  if (roleMain) return roleMain;
  if (articles.length > 1) return articles.join('\n');
  const body = elementSlices(html, 'body')[0];
  return cutFromHeadline(body ?? html);
};

const FOOTNOTE_LINE =
  /^(?:[↑^†]|\^)\s|(?:\bArchived from the original\b)|^Retrieved \d|^" ?\. [A-Z]/;
const CITATION_MARKER =
  /\[ ?\d{1,3} ?\]|\[ ?(?:unreliable source\??|citation needed|note \d+) ?[↑]? ?\]/gi;

const dropReferenceLines = (text: string): string =>
  text
    .replace(CITATION_MARKER, ' ')
    .split('\n')
    .filter((line) => !FOOTNOTE_LINE.test(line.trim()))
    .join('\n');

const MENU_RUN_MIN_LINES = 8;
const MENU_LINE_MAX_CHARS = 40;
const MENU_LINE_KEEP = /[\d.!?%°:;]/;

const FACET_COUNT = /\(\s*\d[\d\s.,]*\s*\)/g;
const PROMO_PERCENT = /-?\d+\s*%/g;

const LIST_INTRODUCTION = /[:\uFF1A]\s*$/;
const LINK_TEXT = /<a\b[^>]*>([^<]{1,60})<\/a>/gi;
const MENU_RUN_LINK_SHARE = 0.5;

export const linkTexts = (html: string): Set<string> =>
  new Set(
    [...html.matchAll(LINK_TEXT)].map((match) =>
      decodeEntities(match[1]!).replace(/\s+/g, ' ').trim().toLowerCase()
    )
  );

const ANCHOR = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
const HREF_ATTR = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const LABEL_ATTR = /\b(?:aria-label|title)\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const IMAGE_ALT = /<img\b[^>]*\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

const firstGroup = (match: RegExpMatchArray | null): string =>
  match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';

const anchorLabel = (attributes: string, inner: string): string =>
  [
    stripTags(inner),
    firstGroup(attributes.match(LABEL_ATTR)),
    firstGroup(inner.match(IMAGE_ALT)),
  ]
    .map((candidate) => singleLine(decodeEntities(candidate)))
    .find((candidate) => candidate.length > 0) ?? '';

export const extractPageLinks = (html: string, pageUrl: string): PageLink[] => {
  const page = pageUrl.replace(/#.*$/, '');
  const links = new Map<string, PageLink>();
  for (const match of html.matchAll(ANCHOR)) {
    if (links.size >= WEB_PAGE_LINKS_MAX) break;
    const attributes = match[1]!;
    const href = decodeEntities(firstGroup(attributes.match(HREF_ATTR)));
    const url = href ? resolveHref(href, page) : null;
    if (!url || url === page || links.has(url)) continue;
    const text = anchorLabel(attributes, match[2]!).slice(
      0,
      WEB_PAGE_LINK_TEXT_MAX_CHARS
    );
    if (text) links.set(url, { url, text });
  }
  return [...links.values()];
};

const dropMenuRuns = (text: string, links: Set<string> = new Set()): string => {
  const lines = text.split('\n');
  const isMenuLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.length > MENU_LINE_MAX_CHARS) {
      return false;
    }
    const body = trimmed.replace(FACET_COUNT, ' ').replace(PROMO_PERCENT, ' ');
    if (!/\p{L}/u.test(body)) return false;
    return !MENU_LINE_KEEP.test(body);
  };
  const linked = (line: string): boolean =>
    links.has(line.trim().toLowerCase());
  const kept: string[] = [];
  for (let start = 0; start < lines.length;) {
    if (!isMenuLine(lines[start]!)) {
      kept.push(lines[start]!);
      start += 1;
      continue;
    }
    let end = start;
    while (end < lines.length && isMenuLine(lines[end]!)) end += 1;
    const run = lines.slice(start, end);
    const linkShare = run.filter(linked).length / run.length;
    const readsAsContent =
      LIST_INTRODUCTION.test(kept[kept.length - 1] ?? '') ||
      (links.size > 0 && linkShare < MENU_RUN_LINK_SHARE);
    if (readsAsContent || run.length < MENU_RUN_MIN_LINES) {
      kept.push(...run);
    }
    start = end;
  }
  return kept.join('\n');
};

const BLOCK_TAGS: ReadonlySet<string> = new Set([
  'p',
  'div',
  'br',
  'li',
  'ul',
  'ol',
  'tr',
  'td',
  'th',
  'table',
  'section',
  'article',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'dt',
  'dd',
  'dl',
  'blockquote',
  'pre',
  'figcaption',
  'option',
  'caption',
]);

const VOID_BLOCK_TAGS = new Set(['br']);
const ROW_TAGS = new Set(['tr']);

const CELL_SEPARATOR = ' | ';
const RECORD_MIN_CELLS = 2;
const RECORD_MAX_CELLS = 16;
const RECORD_CELL_MAX_CHARS = 40;
const BLOCK_MAX_DEPTH = 120;

interface BlockFrame {
  tag: string;
  parts: (string | BlockFrame)[];
}

const isBlockFrame = (part: string | BlockFrame): part is BlockFrame =>
  typeof part !== 'string';

const parseBlockFrames = (html: string): BlockFrame => {
  const root: BlockFrame = { tag: 'root', parts: [] };
  const stack: BlockFrame[] = [root];
  let cursor = 0;
  let skipped = 0;

  for (const blockTag of scanTags(html)) {
    if (!BLOCK_TAGS.has(blockTag.name)) continue;
    const top = stack[stack.length - 1]!;
    top.parts.push(html.slice(cursor, blockTag.start));
    cursor = blockTag.end;

    const tag = blockTag.name;
    if (VOID_BLOCK_TAGS.has(tag)) {
      top.parts.push('\n');
      continue;
    }
    if (blockTag.closing) {
      if (skipped > 0) skipped -= 1;
      else if (stack.length > 1) stack.pop();
      continue;
    }
    if (stack.length >= BLOCK_MAX_DEPTH) {
      skipped += 1;
      continue;
    }
    const frame: BlockFrame = { tag, parts: [] };
    top.parts.push(frame);
    stack.push(frame);
  }

  stack[stack.length - 1]!.parts.push(html.slice(cursor));
  return root;
};

const flattenToCell = (part: string | BlockFrame): string =>
  (isBlockFrame(part)
    ? part.parts.map(flattenToCell).join(' ')
    : stripTags(part)
  )
    .replace(/\s+/g, ' ')
    .trim();

const isLeafFrame = (frame: BlockFrame): boolean =>
  !frame.parts.some(isBlockFrame);

const looksLikeMenuRecord = (record: string): boolean =>
  !MENU_LINE_KEEP.test(
    record.replace(FACET_COUNT, ' ').replace(PROMO_PERCENT, ' ')
  );

const asRecord = (frame: BlockFrame, children: BlockFrame[]): string | null => {
  const cells = children.map(flattenToCell);
  if (cells.some((cell) => cell.length === 0)) return null;
  const record = cells.join(CELL_SEPARATOR);

  if (ROW_TAGS.has(frame.tag)) return record;

  const fitsGrid =
    children.length <= RECORD_MAX_CELLS &&
    children.every(isLeafFrame) &&
    cells.every((cell) => cell.length <= RECORD_CELL_MAX_CHARS);

  return fitsGrid && !looksLikeMenuRecord(record) ? record : null;
};

const renderBlockFrame = (frame: BlockFrame): string => {
  const children = frame.parts.filter(isBlockFrame);
  const ownText = stripTags(
    frame.parts.filter((part): part is string => !isBlockFrame(part)).join(' ')
  ).trim();

  if (children.length >= RECORD_MIN_CELLS && ownText.length === 0) {
    const record = asRecord(frame, children);
    if (record !== null) return record;
  }

  return frame.parts
    .map((part) => (isBlockFrame(part) ? renderBlockFrame(part) : part))
    .join('\n');
};

export const groupBlockRecords = (html: string): string =>
  renderBlockFrame(parseBlockFrames(html));

const SPLIT_GAP = '(?:\\n| \\| | )';
const INTEGER_PART = '(?:\\d{3,}|\\d{1,3}(?: \\d{3})+)';
const AMOUNT_BEFORE_UNIT = new RegExp(
  `(?<![\\p{L}\\p{N}])(${INTEGER_PART})${SPLIT_GAP}(\\d{2}) ?(\\p{L}{1,3}|\\p{Sc})(?![\\p{L}\\p{N}])`,
  'gu'
);
const AMOUNT_AFTER_SYMBOL = new RegExp(
  `(\\p{Sc} ?(?:\\d{3,}|\\d{1,3}(?:[ ,.]\\d{3})+))${SPLIT_GAP}(\\d{2})(?![\\p{L}\\p{N}])`,
  'gu'
);

const AMOUNT_SPLIT_BY_STOP = new RegExp(
  `(?<![\\p{L}\\p{N}])(\\d{1,3}(?: \\d{3})*)\\. (\\d{2}) ?(\\p{L}{1,3}|\\p{Sc})(?![\\p{L}\\p{N}])`,
  'gu'
);

const decimalMarkFor = (integerPart: string): string =>
  integerPart.includes(',') ? '.' : ',';

export const joinSplitAmounts = (text: string): string =>
  text
    .replace(
      AMOUNT_SPLIT_BY_STOP,
      (_, integerPart: string, cents: string, unit: string) =>
        `${integerPart}${decimalMarkFor(integerPart)}${cents} ${unit}`
    )
    .replace(
      AMOUNT_BEFORE_UNIT,
      (_, integerPart: string, cents: string, unit: string) =>
        `${integerPart}${decimalMarkFor(integerPart)}${cents} ${unit}`
    )
    .replace(
      AMOUNT_AFTER_SYMBOL,
      (_, integerPart: string, cents: string) =>
        `${integerPart}${decimalMarkFor(integerPart)}${cents}`
    );

const STRIPPED_RAW_TEXT_ELEMENTS: ReadonlySet<string> = new Set([
  'script',
  'style',
  'noscript',
  'svg',
  'template',
]);
const STRIPPED_NESTED_ELEMENTS: ReadonlySet<string> = new Set([
  'nav',
  'header',
  'footer',
  'aside',
  'select',
  'button',
  'textarea',
]);

export const heuristicExtractText = (html: string): string => {
  const out = isolateMainContent(
    removeElements(
      html.replace(/\sdata-mw=(["'])[\s\S]*?\1/g, ' '),
      STRIPPED_NESTED_ELEMENTS,
      STRIPPED_RAW_TEXT_ELEMENTS
    )
  );
  const normalized = decodeEntities(stripTags(groupBlockRecords(out)))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n');
  return dropMenuRuns(
    dropReferenceLines(joinSplitAmounts(normalized)),
    linkTexts(html)
  ).trim();
};

const JSON_LD_TYPE = /\btype\s*=\s*["']?application\/ld\+json\b/i;

const jsonLdScripts = (html: string): string[] =>
  rawTextContents(html, 'script', (openTag) => JSON_LD_TYPE.test(openTag));

const JSON_LD_TEXT_KEYS = [
  'articleBody',
  'description',
  'text',
  'headline',
] as const;

const JSON_LD_MAX_PARTS = 40;
const JSON_LD_MAX_DEPTH = 6;

const collectJsonLdText = (html: string): string => {
  const parts: string[] = [];

  const visit = (node: unknown, depth: number): void => {
    if (depth > JSON_LD_MAX_DEPTH || parts.length >= JSON_LD_MAX_PARTS) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const record = node as Record<string, unknown>;
    for (const key of JSON_LD_TEXT_KEYS) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) parts.push(value.trim());
    }
    for (const value of Object.values(record)) {
      if (value && typeof value === 'object') visit(value, depth + 1);
    }
  };

  for (const script of jsonLdScripts(html)) {
    try {
      visit(JSON.parse(script), 0);
    } catch {
      continue;
    }
  }

  return [...new Set(parts)].join(' ').replace(/\s+/g, ' ').trim();
};

const AVAILABILITY_LABELS: Record<string, string> = {
  instock: 'in stock',
  outofstock: 'out of stock',
  preorder: 'pre-order',
  discontinued: 'discontinued',
  limitedavailability: 'limited availability',
  soldout: 'sold out',
  backorder: 'back order',
  onlineonly: 'online only',
  instorenow: 'available in store',
};

const normalizeAvailability = (raw: unknown): string | undefined => {
  if (typeof raw !== 'string') return undefined;
  const slug = raw
    .replace(/^https?:\/\/schema\.org\//i, '')
    .toLowerCase()
    .trim();
  return AVAILABILITY_LABELS[slug];
};

const asArray = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

const typeIncludes = (node: Record<string, unknown>, type: string): boolean =>
  asArray(node['@type'] as string | string[] | undefined).some(
    (candidate) =>
      typeof candidate === 'string' &&
      candidate.toLowerCase() === type.toLowerCase()
  );

interface ParsedOffer {
  price?: string;
  currency?: string;
  availability?: string;
}

const parseOfferNode = (node: unknown): ParsedOffer | null => {
  if (!node || typeof node !== 'object') return null;
  const offer = node as Record<string, unknown>;
  const rawPrice = offer.price ?? offer.lowPrice;
  const price =
    typeof rawPrice === 'string' || typeof rawPrice === 'number'
      ? String(rawPrice).trim()
      : undefined;
  const currency =
    typeof offer.priceCurrency === 'string' ? offer.priceCurrency : undefined;
  const availability = normalizeAvailability(offer.availability);
  if (!price && !currency && !availability) return null;
  return { price, currency, availability };
};

const JSON_LD_PRODUCT_MAX_DEPTH = 8;
const PRODUCT_UNWRAP_KEYS = [
  '@graph',
  'mainEntity',
  'object',
  'potentialAction',
  'itemListElement',
  'item',
] as const;

interface CollectedProducts {
  direct: Record<string, unknown>[];
  listed: Record<string, unknown>[];
  groups: Record<string, unknown>[];
}

const collectProductNodes = (html: string): CollectedProducts => {
  const collected: CollectedProducts = { direct: [], listed: [], groups: [] };
  const visit = (node: unknown, depth: number, inList: boolean): void => {
    if (depth > JSON_LD_PRODUCT_MAX_DEPTH) return;
    if (Array.isArray(node)) {
      node.forEach((item) => visit(item, depth + 1, inList));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const record = node as Record<string, unknown>;
    if (typeIncludes(record, 'Product')) {
      (inList ? collected.listed : collected.direct).push(record);
      if (record['@graph'] !== undefined) {
        visit(record['@graph'], depth + 1, inList);
      }
      return;
    }
    if (typeIncludes(record, 'ProductGroup')) {
      collected.groups.push(record);
      return;
    }
    for (const key of PRODUCT_UNWRAP_KEYS) {
      if (record[key] === undefined) continue;
      visit(record[key], depth + 1, inList || key === 'itemListElement');
    }
  };

  for (const script of jsonLdScripts(html)) {
    try {
      visit(JSON.parse(script), 0, false);
    } catch {
      continue;
    }
  }
  return collected;
};

const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const productUrlOf = (product: Record<string, unknown>): string | undefined => {
  const url = textOf(product.url) ?? textOf(product['@id']);
  return url && /^https?:\/\//i.test(url) ? url : undefined;
};

const firstOfferOf = (product: Record<string, unknown>): ParsedOffer | null =>
  asArray(product.offers as unknown)
    .map(parseOfferNode)
    .find((offer): offer is ParsedOffer => offer !== null) ?? null;

const productItemOf = (
  product: Record<string, unknown>
): StructuredProductItem | undefined => {
  const offer = firstOfferOf(product);
  const item: StructuredProductItem = {
    name: textOf(product.name),
    price: offer?.price,
    currency: offer?.currency,
    availability: offer?.availability,
    url: productUrlOf(product),
  };
  return item.name || item.price ? item : undefined;
};

const extractProductItems = (
  products: Record<string, unknown>[]
): StructuredProductItem[] =>
  products
    .map(productItemOf)
    .filter((item): item is StructuredProductItem => item !== undefined)
    .slice(0, WEB_PRODUCT_LIST_MAX_ITEMS);

const VARIANT_ATTRIBUTE_KEYS = ['size', 'color', 'colour', 'material'] as const;

const attributeText = (value: unknown): string | undefined =>
  textOf(value) ??
  (typeof value === 'number' ? String(value) : undefined) ??
  textOf((value as Record<string, unknown> | null)?.name);

const variantLabelOf = (
  variant: Record<string, unknown>
): string | undefined => {
  const name = textOf(variant.name);
  const attributes = [
    ...VARIANT_ATTRIBUTE_KEYS.map((key) => attributeText(variant[key])),
    ...asArray(variant.additionalProperty as unknown).map((property) =>
      attributeText((property as Record<string, unknown> | null)?.value)
    ),
  ].filter((value): value is string => !!value && !name?.includes(value));
  if (!name && attributes.length === 0) return undefined;
  const joined = attributes.join(', ');
  return name ? (joined ? `${name} (${joined})` : name) : joined;
};

const variantCountOf = (group: Record<string, unknown>): number =>
  asArray(group.hasVariant as unknown).length;

const largestGroupOf = (
  groups: Record<string, unknown>[]
): Record<string, unknown> =>
  groups.reduce((best, group) =>
    variantCountOf(group) > variantCountOf(best) ? group : best
  );

const extractProductGroup = (
  group: Record<string, unknown>
): StructuredProduct | undefined => {
  const variants = asArray(group.hasVariant as unknown).filter(
    (variant): variant is Record<string, unknown> =>
      !!variant && typeof variant === 'object'
  );
  const name = textOf(group.name);
  const priced = extractProductItems(variants).filter((item) => item.price);
  if (priced.length > 0) return { name, items: priced };
  const labels = [
    ...new Set(
      variants
        .map(variantLabelOf)
        .filter((label): label is string => label !== undefined)
    ),
  ].slice(0, WEB_PRODUCT_VARIANTS_MAX);
  if (labels.length === 0) return name ? { name } : undefined;
  return { name, variants: labels };
};

const extractSingleJsonLdProduct = (
  product: Record<string, unknown>
): StructuredProduct | undefined => {
  const name = textOf(product.name);

  const offers = asArray(product.offers as unknown)
    .map(parseOfferNode)
    .filter((offer): offer is ParsedOffer => offer !== null);
  const distinctPrices = new Set(
    offers
      .map((offer) => offer.price)
      .filter((price): price is string => !!price)
  );
  if (distinctPrices.size > 1) {
    return name ? { name } : undefined;
  }

  const offer = offers[0];
  if (!name && !offer) return undefined;
  return {
    name,
    price: offer?.price,
    currency: offer?.currency,
    availability: offer?.availability,
  };
};

const extractJsonLdProduct = (html: string): StructuredProduct | undefined => {
  const { direct, listed, groups } = collectProductNodes(html);
  const singles =
    direct.length > 0 ? direct : listed.length === 1 ? listed : [];
  if (singles.length === 1) return extractSingleJsonLdProduct(singles[0]!);
  if (direct.length > 1) return undefined;
  if (groups.length > 0) return extractProductGroup(largestGroupOf(groups));
  const items = extractProductItems(listed);
  return items.length > 0 ? { items } : undefined;
};

const extractOpenGraphProduct = (
  metaTags: Map<string, string>
): StructuredProduct | undefined => {
  const amount = metaTags.get('product:price:amount')?.trim();
  if (!amount) return undefined;
  return {
    price: amount,
    currency: metaTags.get('product:price:currency')?.trim(),
  };
};

const declaresNonProductPage = (metaTags: Map<string, string>): boolean => {
  const type = metaTags
    .get('og:type')
    ?.trim()
    .toLowerCase()
    .replace(/^og:/, '');
  return !!type && type !== 'product' && !type.startsWith('product.');
};

const extractStructuredProductFromMeta = (
  html: string,
  metaTags: Map<string, string>
): StructuredProduct | undefined => {
  const jsonLd = extractJsonLdProduct(html);
  if (jsonLd?.items || jsonLd?.variants) return jsonLd;
  if (declaresNonProductPage(metaTags)) return undefined;
  return jsonLd ?? extractOpenGraphProduct(metaTags);
};

export const extractStructuredProduct = (
  html: string
): StructuredProduct | undefined =>
  extractStructuredProductFromMeta(html, extractMetaTags(html));

const extractMetaDescription = (metaTags: Map<string, string>): string =>
  decodeEntities(
    metaTags.get('og:description') ?? metaTags.get('description') ?? ''
  ).trim();

const BOT_WALL_PHRASES =
  /are you a robot|unusual traffic|verify you are human|verify you're human|checking your browser|enable javascript and cookies|just a moment|attention required|access denied|request blocked|pardon our interruption/i;

const BOT_WALL_MAX_TEXT_CHARS = 800;

const CHALLENGE_MARKERS =
  /cf-browser-verification|id=["']challenge-(?:form|running)|id=["']cf-challenge-running|(?:src|action)=["'][^"']*(?:recaptcha|hcaptcha|turnstile|challenge)|id=["']captcha/i;

export const hasChallengeMarkers = (html: string): boolean =>
  CHALLENGE_MARKERS.test(html);

export const looksLikeBotWall = (text: string, title?: string): boolean => {
  if (title && BOT_WALL_PHRASES.test(title)) return true;
  return text.length < BOT_WALL_MAX_TEXT_CHARS && BOT_WALL_PHRASES.test(text);
};

export const fetchHtml = async (
  url: string,
  timeoutMs: number = URL_FETCH_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<string> => {
  assertPublicHttpUrl(url);
  return fetchTextWithLimit(url, {
    timeoutMs,
    signal,
    headers: { 'User-Agent': URL_FETCH_USER_AGENT, 'Accept': 'text/html' },
    maxBytes: URL_FETCH_MAX_BYTES,
    contentTypePattern: URL_FETCH_ACCEPTED_CONTENT_TYPE,
  });
};

const sanitizeProductItem = (
  item: StructuredProductItem
): StructuredProductItem => ({
  name: item.name && sanitizeUntrustedText(item.name),
  price: item.price && sanitizeUntrustedText(item.price),
  currency: item.currency && sanitizeUntrustedText(item.currency),
  availability: item.availability,
  url: item.url && sanitizeUntrustedText(item.url),
});

const sanitizeProduct = (
  product: StructuredProduct | undefined
): StructuredProduct | undefined =>
  product && {
    ...product,
    name: product.name && sanitizeUntrustedText(product.name),
    price: product.price && sanitizeUntrustedText(product.price),
    currency: product.currency && sanitizeUntrustedText(product.currency),
    items: product.items?.map(sanitizeProductItem),
    variants: product.variants?.map(sanitizeUntrustedText),
  };

const TRAILING_JSON_LD_MAX_CHARS = 200_000;

const productBeyondParseLimit = (
  fetched: string,
  metaTags: Parameters<typeof extractStructuredProductFromMeta>[1]
): StructuredProduct | undefined => {
  if (fetched.length <= URL_PARSE_MAX_CHARS) return undefined;
  let budget = TRAILING_JSON_LD_MAX_CHARS;
  const kept = jsonLdScripts(fetched).filter((script) => {
    if (script.length > budget) return false;
    budget -= script.length;
    return true;
  });
  if (kept.length === 0) return undefined;
  const scriptsOnly = kept
    .map((script) => `<script type="application/ld+json">${script}</script>`)
    .join('');
  return extractStructuredProductFromMeta(scriptsOnly, metaTags);
};

export const extractArticle = async (
  url: string,
  timeoutMs?: number,
  signal?: AbortSignal,
  onExtractMs?: (ms: number) => void
): Promise<ExtractedArticle> => {
  const fetched = await fetchHtml(url, timeoutMs, signal);
  const extractStartedAt = Date.now();
  const article = articleFromHtml(fetched, url);
  onExtractMs?.(Date.now() - extractStartedAt);
  return article;
};

export const articleFromHtml = (
  fetched: string,
  url: string
): ExtractedArticle => {
  const html =
    fetched.length > URL_PARSE_MAX_CHARS
      ? fetched.slice(0, URL_PARSE_MAX_CHARS)
      : fetched;
  const metaTags = extractMetaTags(html);
  const title = sanitizeUntrustedText(
    extractTitle(html, metaTags) ?? hostname(url)
  );
  const product = sanitizeProduct(
    extractStructuredProductFromMeta(html, metaTags) ??
      productBeyondParseLimit(fetched, metaTags)
  );

  let text = heuristicExtractText(html);
  if (text.length < WEB_CONTENT_MIN_CHARS) {
    const structured = [
      collectJsonLdText(html),
      extractMetaDescription(metaTags),
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (structured.length > text.length) text = structured;
  }
  text = sanitizeUntrustedText(text);

  if (hasChallengeMarkers(html) && text.length < BOT_WALL_MAX_TEXT_CHARS) {
    return { url, title, text: '', siteName: hostname(url) };
  }

  return {
    url,
    title,
    text,
    siteName: hostname(url),
    product,
    links: extractPageLinks(html, url),
  };
};
