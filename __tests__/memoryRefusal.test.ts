import { memoryRefusalForTurn } from '../components/chat-screen/send/memoryRefusal';
import * as memoryHeadroom from '../utils/memoryHeadroom';
import type { MemoryHungryStep } from '../constants/device-memory';

const needs = (
  overrides: Partial<Parameters<typeof memoryRefusalForTurn>[0]>
) => ({
  hasImage: false,
  usesDocuments: false,
  usesWebSearch: false,
  ...overrides,
});

const shortOn = (...steps: MemoryHungryStep[]) =>
  jest
    .spyOn(memoryHeadroom, 'hasHeadroomFor')
    .mockImplementation((step) => !steps.includes(step));

afterEach(() => jest.restoreAllMocks());

describe('memoryRefusalForTurn', () => {
  it('refuses nothing when the turn uses no memory-hungry feature, even with no headroom', () => {
    shortOn('image', 'documents', 'webSearch', 'digest', 'dictation');
    expect(memoryRefusalForTurn(needs({}))).toBeNull();
  });

  it('refuses an image only when headroom for images is short', () => {
    shortOn('image');
    expect(memoryRefusalForTurn(needs({ hasImage: true }))).toBe(
      'no-memory-for-image'
    );
  });

  it('refuses documents only when headroom for documents is short', () => {
    shortOn('documents');
    expect(memoryRefusalForTurn(needs({ usesDocuments: true }))).toBe(
      'no-memory-for-documents'
    );
  });

  it('refuses web search only when headroom for it is short', () => {
    shortOn('webSearch');
    expect(memoryRefusalForTurn(needs({ usesWebSearch: true }))).toBe(
      'no-memory-for-web-search'
    );
  });

  it('lets each feature through when only another feature is short', () => {
    shortOn('webSearch');
    expect(memoryRefusalForTurn(needs({ hasImage: true }))).toBeNull();
    expect(memoryRefusalForTurn(needs({ usesDocuments: true }))).toBeNull();
  });

  it('lets every feature through when headroom is ample', () => {
    shortOn();
    expect(
      memoryRefusalForTurn(
        needs({ hasImage: true, usesDocuments: true, usesWebSearch: true })
      )
    ).toBeNull();
  });

  it('checks the image before documents and documents before web search', () => {
    const all = needs({
      hasImage: true,
      usesDocuments: true,
      usesWebSearch: true,
    });
    shortOn('image', 'documents', 'webSearch');
    expect(memoryRefusalForTurn(all)).toBe('no-memory-for-image');
    shortOn('documents', 'webSearch');
    expect(memoryRefusalForTurn(all)).toBe('no-memory-for-documents');
    shortOn('webSearch');
    expect(memoryRefusalForTurn(all)).toBe('no-memory-for-web-search');
  });
});
