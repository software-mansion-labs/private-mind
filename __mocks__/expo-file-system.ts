export const Paths = {
  cache: { uri: 'file:///cache/' },
  document: { uri: 'file:///documents/' },
};

export const writtenFiles = new Map<string, string>();
export const existingFiles = new Set<string>();
export const fileSizes = new Map<string, number>();
export const fileModificationTimes = new Map<string, number>();

export const File = jest
  .fn()
  .mockImplementation((uriOrDir: any, ...names: string[]) => {
    const base = typeof uriOrDir === 'string' ? uriOrDir : uriOrDir.uri;
    const uri = names.length ? `${base}${names.join('/')}` : base;
    return {
      uri,
      size: fileSizes.get(uri) ?? 0,
      modificationTime: fileModificationTimes.get(uri),
      exists: existingFiles.has(uri),
      text: jest.fn(async () => writtenFiles.get(uri) ?? ''),
      textSync: jest.fn(() => writtenFiles.get(uri) ?? ''),
      write: jest.fn(async (contents: string) => {
        await Promise.resolve();
        writtenFiles.set(uri, contents);
        existingFiles.add(uri);
      }),
      writeSync: jest.fn((contents: string) => {
        writtenFiles.set(uri, contents);
        existingFiles.add(uri);
      }),
      copy: jest.fn(async () => {}),
      delete: jest.fn(() => {
        writtenFiles.delete(uri);
        existingFiles.delete(uri);
      }),
    };
  });

export const Directory = jest
  .fn()
  .mockImplementation((parent: any, ...names: string[]) => {
    const base = typeof parent === 'string' ? parent : parent.uri;
    const uri = `${base}${names.join('/')}/`;
    return {
      uri,
      exists: [...writtenFiles.keys()].some((file) => file.startsWith(uri)),
      create: jest.fn(),
      list: jest.fn(() =>
        [...writtenFiles.keys()]
          .filter((file) => file.startsWith(uri))
          .map((file) => new File(file))
      ),
    };
  });
