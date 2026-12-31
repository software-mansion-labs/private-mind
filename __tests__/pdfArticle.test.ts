jest.mock('../utils/web/security/outboundFetch', () => ({
  ...jest.requireActual('../utils/web/security/outboundFetch'),
  fetchBytesWithLimit: jest.fn(),
}));
jest.mock('../utils/web/url/extractArticle', () => ({
  ...jest.requireActual('../utils/web/url/extractArticle'),
  extractArticle: jest.fn(),
}));

import { readPDF } from 'react-native-pdfium';
import { File } from 'expo-file-system';
import { extractPdfArticle, extractWebPage } from '../utils/web/url/pdfArticle';
import { extractArticle } from '../utils/web/url/extractArticle';
import {
  fetchBytesWithLimit,
  UnsupportedContentTypeError,
} from '../utils/web/security/outboundFetch';
import { WEB_PDF_MAX_BYTES } from '../constants/web';

const pdfBytes = new TextEncoder().encode('%PDF-1.7 body');
const pdfUrl = 'https://verde.example/files/Lunch%20Menu.pdf';

const html = { url: 'x', title: 'Page', text: 'page text' };

beforeEach(() => {
  jest.clearAllMocks();
  (fetchBytesWithLimit as jest.Mock).mockResolvedValue({
    bytes: pdfBytes,
    contentType: 'application/pdf',
  });
  (readPDF as jest.Mock).mockResolvedValue('Lunch menu\nsoup 12 zl');
  (extractArticle as jest.Mock).mockResolvedValue(html);
});

describe('extractPdfArticle', () => {
  it('reads the text of the downloaded PDF and names it after the file', async () => {
    const article = await extractPdfArticle(pdfUrl);

    expect(article).toMatchObject({
      url: pdfUrl,
      title: 'Lunch Menu.pdf',
      siteName: 'verde.example',
    });
    expect(article.text).toContain('soup 12 zl');
  });

  it('limits the download to the PDF size cap', async () => {
    await extractPdfArticle(pdfUrl, 5000);

    expect(fetchBytesWithLimit).toHaveBeenCalledWith(
      pdfUrl,
      expect.objectContaining({ maxBytes: WEB_PDF_MAX_BYTES, timeoutMs: 5000 })
    );
  });

  it('hands pdfium a path without the file scheme and deletes the temp file', async () => {
    await extractPdfArticle(pdfUrl);

    const path = (readPDF as jest.Mock).mock.calls[0]![0] as string;
    expect(path.startsWith('file://')).toBe(false);
    const file = (File as unknown as jest.Mock).mock.results[0]!.value;
    expect(file.delete).toHaveBeenCalledTimes(1);
  });

  it('deletes the temp file even when pdfium fails', async () => {
    (readPDF as jest.Mock).mockRejectedValue(new Error('corrupt'));

    await expect(extractPdfArticle(pdfUrl)).rejects.toThrow('corrupt');
    const file = (File as unknown as jest.Mock).mock.results[0]!.value;
    expect(file.delete).toHaveBeenCalledTimes(1);
  });

  it('refuses a body that does not start with %PDF without touching disk', async () => {
    (fetchBytesWithLimit as jest.Mock).mockResolvedValue({
      bytes: new TextEncoder().encode('<html>nope</html>'),
      contentType: 'application/pdf',
    });

    await expect(extractPdfArticle(pdfUrl)).rejects.toThrow('Not a PDF');
    expect(File).not.toHaveBeenCalled();
    expect(readPDF).not.toHaveBeenCalled();
  });

  it('refuses a private host', async () => {
    await expect(
      extractPdfArticle('http://192.168.0.2/menu.pdf')
    ).rejects.toThrow('private');
    expect(fetchBytesWithLimit).not.toHaveBeenCalled();
  });
});

describe('extractWebPage', () => {
  it('sends a .pdf address straight to the PDF reader', async () => {
    await extractWebPage(pdfUrl);

    expect(extractArticle).not.toHaveBeenCalled();
    expect(readPDF).toHaveBeenCalled();
  });

  it('reads an ordinary page as HTML', async () => {
    const article = await extractWebPage('https://verde.example/menu');

    expect(article).toBe(html);
    expect(readPDF).not.toHaveBeenCalled();
  });

  it('retries as a PDF when the page turns out to be one', async () => {
    (extractArticle as jest.Mock).mockRejectedValue(
      new UnsupportedContentTypeError('application/pdf')
    );

    const article = await extractWebPage('https://verde.example/download?id=4');

    expect(article.text).toContain('soup 12 zl');
  });

  it('rethrows other unsupported content types and other errors', async () => {
    (extractArticle as jest.Mock).mockRejectedValue(
      new UnsupportedContentTypeError('image/png')
    );
    await expect(extractWebPage('https://verde.example/a')).rejects.toThrow(
      'image/png'
    );

    (extractArticle as jest.Mock).mockRejectedValue(new Error('Fetch failed'));
    await expect(extractWebPage('https://verde.example/b')).rejects.toThrow(
      'Fetch failed'
    );
  });
});
