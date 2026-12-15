import {
  createKnowledgeTools,
  currencyCodeOf,
} from '../utils/tools/knowledgeTools';
import type { ChatTool } from '../utils/tools/chatTools';

const toolNamed = (tools: ChatTool[], name: string) =>
  tools.find((tool) => tool.schema.name === name);

describe('knowledge tools', () => {
  it('offers document and chat search only when the turn can run them', () => {
    expect(createKnowledgeTools({}).map((tool) => tool.schema.name)).toEqual([
      'convert_units',
    ]);
    expect(
      createKnowledgeTools({
        searchDocuments: async () => '',
        searchConversations: async () => '',
      }).map((tool) => tool.schema.name)
    ).toEqual(['search_documents', 'search_conversations', 'convert_units']);
  });

  it('converts units offline', async () => {
    const convert = toolNamed(createKnowledgeTools({}), 'convert_units')!;
    await expect(
      convert.execute({ value: '42', from: 'kilometers', to: 'miles' })
    ).resolves.toBe('42 km = 26.0976 mi');
  });

  it('shows a conversion as amount, source unit and target unit', () => {
    const convert = toolNamed(createKnowledgeTools({}), 'convert_units')!;
    expect(convert.preview?.({ value: '42', from: 'km', to: 'mi' })).toBe(
      '42 km → mi'
    );
    expect(convert.preview?.({ value: '42', from: 'km' })).toBeUndefined();
  });

  it('reads pounds next to a weight as pounds of weight, not sterling', async () => {
    const convert = toolNamed(createKnowledgeTools({}), 'convert_units')!;
    await expect(
      convert.execute({ value: '5', from: 'GBP', to: 'kg' })
    ).resolves.toMatch(/^5 lb = 2\.26/);
  });

  it('says what went wrong with a conversion', async () => {
    const convert = toolNamed(createKnowledgeTools({}), 'convert_units')!;
    await expect(
      convert.execute({ value: 'many', from: 'km', to: 'mi' })
    ).resolves.toBe('Error: "many" is not a number.');
    await expect(
      convert.execute({ value: '1', from: 'kg', to: 'km' })
    ).resolves.toBe('Error: cannot convert mass (kg) to length (km).');
  });

  it('asks for Web before converting currency, since rates are live', async () => {
    const convert = toolNamed(createKnowledgeTools({}), 'convert_units')!;
    await expect(
      convert.execute({ value: '100', from: 'dollars', to: 'EUR' })
    ).resolves.toBe(
      'Error: currency conversion needs live rates; turn on Web in this chat.'
    );
  });

  it('converts currency through the rate source when Web is on', async () => {
    const convertCurrency = jest.fn(async () => '100 USD = 92.1 EUR');
    const convert = toolNamed(
      createKnowledgeTools({ convertCurrency }),
      'convert_units'
    )!;
    await expect(
      convert.execute({ value: '100', from: 'dollars', to: 'euro' })
    ).resolves.toBe('100 USD = 92.1 EUR');
    expect(convertCurrency).toHaveBeenCalledWith(100, 'USD', 'EUR', undefined);
  });

  it('reads currency codes and names, and leaves pounds of weight alone', () => {
    expect(currencyCodeOf('pln')).toBe('PLN');
    expect(currencyCodeOf('złoty')).toBe('PLN');
    expect(currencyCodeOf('pound')).toBeUndefined();
    expect(currencyCodeOf('mph')).toBeUndefined();
  });

  it('searches the documents with the query the model chose', async () => {
    const searchDocuments = jest.fn(
      async () => '[lease.pdf] Notice: 3 months.'
    );
    const search = toolNamed(
      createKnowledgeTools({ searchDocuments }),
      'search_documents'
    )!;
    await expect(search.execute({ query: 'notice period' })).resolves.toBe(
      '[lease.pdf] Notice: 3 months.'
    );
    expect(searchDocuments).toHaveBeenCalledWith('notice period', undefined);
  });

  it('tells the model when the documents hold nothing on the query', async () => {
    const search = toolNamed(
      createKnowledgeTools({ searchDocuments: async () => '' }),
      'search_documents'
    )!;
    await expect(search.execute({ query: 'pets' })).resolves.toBe(
      'The documents say nothing about "pets".'
    );
  });

  it('passes the chat search through', async () => {
    const search = toolNamed(
      createKnowledgeTools({
        searchConversations: async (query) => `hits for ${query}`,
      }),
      'search_conversations'
    )!;
    await expect(search.execute({ query: 'dog' })).resolves.toBe(
      'hits for dog'
    );
  });

  it('names the side that is not a currency instead of calling the other unit unknown', async () => {
    const convert = toolNamed(
      createKnowledgeTools({ convertCurrency: async () => '' }),
      'convert_units'
    )!;
    await expect(
      convert.execute({ value: '250', from: 'EUR', to: 'ZPL' })
    ).resolves.toBe(
      'Error: "ZPL" is not a currency I know; use ISO codes such as EUR, USD or PLN.'
    );
  });

  it('reads currency names written out in full', () => {
    expect(currencyCodeOf('Polish zloty')).toBe('PLN');
    expect(currencyCodeOf('US dollars')).toBe('USD');
  });
});
