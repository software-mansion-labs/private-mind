import { File, Paths } from 'expo-file-system';
import { readPDF } from 'react-native-pdfium';
import {
  URL_FETCH_TIMEOUT_MS,
  URL_FETCH_USER_AGENT,
  WEB_PDF_MAX_BYTES,
} from '../../../constants/web';
import { normalizePdfText } from '../../fileReaders';
import {
  assertPublicHttpUrl,
  fetchBytesWithLimit,
  UnsupportedContentTypeError,
} from '../security/outboundFetch';
import { sanitizeUntrustedText } from '../security/untrustedContent';
import type { ExtractedArticle } from '../types';
import { hostname } from '../hostname';
import { extractArticle } from './extractArticle';

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46];
const PDF_URL = /\.pdf(?:$|[?#])/i;
const PDF_CONTENT_TYPE = /pdf/i;
const FILE_URI_SCHEME = 'file://';

const hasPdfSignature = (bytes: Uint8Array): boolean =>
  PDF_SIGNATURE.every((byte, index) => bytes[index] === byte);

const fileNameOf = (url: string): string => {
  const path = url.replace(/[?#].*$/, '');
  const last = path.slice(path.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(last) || hostname(url);
  } catch {
    return last || hostname(url);
  }
};

const tempFileName = (): string =>
  `web-pdf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}.pdf`;

const deleteQuietly = (file: File): void => {
  try {
    file.delete();
  } catch {
    return;
  }
};

export const isPdfUrl = (url: string): boolean => PDF_URL.test(url);

export const extractPdfArticle = async (
  url: string,
  timeoutMs: number = URL_FETCH_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<ExtractedArticle> => {
  assertPublicHttpUrl(url);
  const { bytes } = await fetchBytesWithLimit(url, {
    timeoutMs,
    signal,
    headers: {
      'User-Agent': URL_FETCH_USER_AGENT,
      'Accept': 'application/pdf',
    },
    maxBytes: WEB_PDF_MAX_BYTES,
  });
  if (!hasPdfSignature(bytes)) {
    throw new Error(`Not a PDF document: ${url}`);
  }
  const file = new File(Paths.cache, tempFileName());
  try {
    file.write(bytes);
    const raw = await readPDF(file.uri.replace(FILE_URI_SCHEME, ''));
    return {
      url,
      title: sanitizeUntrustedText(fileNameOf(url)),
      text: sanitizeUntrustedText(normalizePdfText(raw)),
      siteName: hostname(url),
    };
  } finally {
    deleteQuietly(file);
  }
};

export const extractWebPage = async (
  url: string,
  timeoutMs?: number,
  signal?: AbortSignal,
  onExtractMs?: (ms: number) => void
): Promise<ExtractedArticle> => {
  if (isPdfUrl(url)) return extractPdfArticle(url, timeoutMs, signal);
  try {
    return await extractArticle(url, timeoutMs, signal, onExtractMs);
  } catch (error) {
    if (
      error instanceof UnsupportedContentTypeError &&
      PDF_CONTENT_TYPE.test(error.contentType)
    ) {
      return extractPdfArticle(url, timeoutMs, signal);
    }
    throw error;
  }
};
