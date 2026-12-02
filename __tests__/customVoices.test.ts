import type { ReverbVoice } from 'react-native-executorch';
import { existingFiles, writtenFiles } from '../__mocks__/expo-file-system';
import {
  deleteCustomVoice,
  listCustomVoices,
  loadCustomVoice,
  saveCustomVoice,
} from '../utils/read-aloud/custom-voice/customVoices';

const voice = (language: 'en' | 'de'): ReverbVoice => ({
  codes: BigInt64Array.from(
    new Array(16).fill(0).map((_, i) => BigInt(i) * 3n)
  ),
  transcript: 'Hello.',
  language,
});

beforeEach(() => {
  writtenFiles.clear();
  existingFiles.clear();
});

describe('saved custom voices', () => {
  it('saves a voice and loads it back with identical codes', async () => {
    const original = voice('en');
    await saveCustomVoice({ id: 'a1', name: 'Mine', language: 'en' }, original);

    const loaded = await loadCustomVoice('a1');
    expect(Array.from(loaded.codes)).toEqual(Array.from(original.codes));
    expect(loaded.transcript).toBe('Hello.');
  });

  it('lists saved voices by name', async () => {
    await saveCustomVoice(
      { id: 'b', name: 'Zed', language: 'de' },
      voice('de')
    );
    await saveCustomVoice(
      { id: 'a', name: 'Amy', language: 'en' },
      voice('en')
    );
    expect(await listCustomVoices()).toEqual([
      { id: 'a', name: 'Amy', language: 'en' },
      { id: 'b', name: 'Zed', language: 'de' },
    ]);
  });

  it('lists nothing before any voice is saved', async () => {
    expect(await listCustomVoices()).toEqual([]);
  });

  it('removes a deleted voice from the list and from loading', async () => {
    await saveCustomVoice(
      { id: 'a', name: 'Amy', language: 'en' },
      voice('en')
    );
    deleteCustomVoice('a');
    expect(await listCustomVoices()).toEqual([]);
    await expect(loadCustomVoice('a')).rejects.toThrow('no longer exists');
  });

  it('skips a damaged file instead of failing the whole list', async () => {
    await saveCustomVoice(
      { id: 'a', name: 'Amy', language: 'en' },
      voice('en')
    );
    writtenFiles.set('file:///documents/read-aloud-voices/bad.json', '{oops');
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await listCustomVoices()).toEqual([
      { id: 'a', name: 'Amy', language: 'en' },
    ]);
  });

  it('lists and deletes a voice whose file name differs from its inner id', async () => {
    await saveCustomVoice(
      { id: 'inner', name: 'Amy', language: 'en' },
      voice('en')
    );
    const json = writtenFiles.get(
      'file:///documents/read-aloud-voices/inner.json'
    )!;
    writtenFiles.delete('file:///documents/read-aloud-voices/inner.json');
    existingFiles.delete('file:///documents/read-aloud-voices/inner.json');
    writtenFiles.set('file:///documents/read-aloud-voices/renamed.json', json);
    existingFiles.add('file:///documents/read-aloud-voices/renamed.json');

    const listed = await listCustomVoices();
    expect(listed).toEqual([{ id: 'renamed', name: 'Amy', language: 'en' }]);

    deleteCustomVoice(listed[0]!.id);
    expect(await listCustomVoices()).toEqual([]);
  });
});

describe('voice ids that need encoding', () => {
  it('lists a voice back under the id it was saved with', async () => {
    const id = 'mój głos/1 #2';
    await saveCustomVoice({ id, name: 'Odd', language: 'en' }, voice('en'));

    expect(await listCustomVoices()).toEqual([
      { id, name: 'Odd', language: 'en' },
    ]);
    expect((await loadCustomVoice(id)).transcript).toBe('Hello.');
    deleteCustomVoice(id);
    expect(await listCustomVoices()).toEqual([]);
  });

  it('writes the file under the encoded id', async () => {
    await saveCustomVoice(
      { id: 'a b', name: 'Odd', language: 'en' },
      voice('en')
    );
    expect([...writtenFiles.keys()]).toEqual([
      'file:///documents/read-aloud-voices/a%20b.json',
    ]);
  });
});
