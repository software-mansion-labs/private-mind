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
  .mockImplementation((uriOrDir: any, name?: string) => {
    const uri = name
      ? `${typeof uriOrDir === 'string' ? uriOrDir : uriOrDir.uri}${name}`
      : typeof uriOrDir === 'string'
        ? uriOrDir
        : uriOrDir.uri;
    return {
      uri,
      size: fileSizes.get(uri) ?? 0,
      modificationTime: fileModificationTimes.get(uri),
      exists: existingFiles.has(uri),
      text: jest.fn(async () => writtenFiles.get(uri) ?? ''),
      write: jest.fn(async (contents: string) => {
        writtenFiles.set(uri, contents);
      }),
      copy: jest.fn(async () => {}),
      delete: jest.fn(),
    };
  });
