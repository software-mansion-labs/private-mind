import { searchChatDocuments } from '../components/chat-screen/send/searchChatDocuments';
import { hybridRetrieve } from '../utils/hybridRetrieval';
import { loadWholeDocuments } from '../utils/messageSources';

jest.mock('../utils/hybridRetrieval', () => ({ hybridRetrieve: jest.fn() }));
jest.mock('../utils/messageSources', () => ({
  loadWholeDocuments: jest.fn(),
}));

const contract = {
  id: 7,
  name: 'rental-contract.txt',
  firstChunk: 'RESIDENTIAL TENANCY AGREEMENT',
};
const search = (sourceTokenBudget: number | undefined, query = 'किराया') =>
  searchChatDocuments(query, {
    sourceIds: [7],
    attachmentSourceIds: [],
    vectorStore: {} as never,
    sources: [contract] as never,
    embeddings: null,
    model: null,
    sourceTokenBudget,
  });

describe('searchChatDocuments', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns the retrieved chunks when retrieval finds some', async () => {
    (hybridRetrieve as jest.Mock).mockResolvedValue([
      {
        document: '2. Rent. 2,400 PLN',
        similarity: 0.8,
        metadata: { name: 'rental-contract.txt' },
      },
    ]);
    await expect(search(4000)).resolves.toBe(
      '[rental-contract.txt] 2. Rent. 2,400 PLN'
    );
    expect(loadWholeDocuments).not.toHaveBeenCalled();
  });

  it('hands over the whole document when a query in another language retrieves nothing', async () => {
    (hybridRetrieve as jest.Mock).mockResolvedValue([]);
    (loadWholeDocuments as jest.Mock).mockResolvedValue([
      {
        document: 'RESIDENTIAL TENANCY AGREEMENT … 2. Rent. 2,400 PLN',
        similarity: 1,
        metadata: { name: 'rental-contract.txt' },
      },
    ]);
    await expect(search(4000)).resolves.toContain('2,400 PLN');
    expect(loadWholeDocuments).toHaveBeenCalledWith([contract], {}, 4000);
  });

  it('hands over the whole document when the query misses the wording it uses (S26: "small repairs")', async () => {
    (hybridRetrieve as jest.Mock).mockResolvedValue([]);
    (loadWholeDocuments as jest.Mock).mockResolvedValue([
      {
        document:
          "7. Repairs. Minor repairs under 300 PLN are the tenant's responsibility.",
        similarity: 1,
        metadata: { name: 'rental-contract.txt' },
      },
    ]);
    await expect(search(4000, 'small repairs')).resolves.toContain(
      'Minor repairs under 300 PLN'
    );
  });

  it('returns nothing when the model has no source budget to fit a whole document', async () => {
    (hybridRetrieve as jest.Mock).mockResolvedValue([]);
    await expect(search(undefined)).resolves.toBe('');
    expect(loadWholeDocuments).not.toHaveBeenCalled();
  });
});
