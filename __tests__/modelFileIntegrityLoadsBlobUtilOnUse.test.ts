let mockBlobUtilLoads = 0;
const mockHash = jest.fn();

jest.mock('react-native-blob-util', () => {
  mockBlobUtilLoads += 1;
  return { __esModule: true, default: { fs: { hash: mockHash } } };
});

type Integrity = typeof import('../utils/modelFileIntegrity');
type FileSystemMock = typeof import('../__mocks__/expo-file-system');

const WEIGHTS_URL =
  'https://huggingface.co/software-mansion/LFM2.5-ExecuTorch/resolve/v0.11.0/vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte';
const PUBLISHED_SIZE = 648_867_584;
const PUBLISHED_SHA256 =
  'd60e6b54cd05d7b5d23465e39dda336c4b156d1cf8f32528a49595c6d953ed16';

const publishedListing = [
  {
    path: 'vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte',
    lfs: { oid: PUBLISHED_SHA256, size: PUBLISHED_SIZE },
  },
];

let integrity: Integrity;
let weightsUri: string;

const freshIntegrityCheck = () => {
  jest.resetModules();
  mockBlobUtilLoads = 0;
  integrity = require('../utils/modelFileIntegrity');
  weightsUri = require('../utils/downloadedCopy').downloadedCopyUri(
    WEIGHTS_URL
  );
};

const putWeightsOnDisk = (size: number) => {
  const files: FileSystemMock = require('expo-file-system');
  files.existingFiles.add(weightsUri);
  files.fileSizes.set(weightsUri, size);
  files.fileModificationTimes.set(weightsUri, 1_764_500_000_000);
};

beforeEach(() => {
  mockHash.mockReset();
  mockHash.mockResolvedValue(PUBLISHED_SHA256);
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => publishedListing,
  })) as unknown as typeof fetch;
  freshIntegrityCheck();
});

describe('the damaged-file check and react-native-blob-util', () => {
  it('does not load react-native-blob-util when the check is imported', () => {
    expect(integrity.checkDownloadedModelFile).toBeInstanceOf(Function);
    expect(mockBlobUtilLoads).toBe(0);
  });

  it('decides whether a model file needs verifying without loading it', async () => {
    putWeightsOnDisk(PUBLISHED_SIZE);

    await integrity.noteModelLoadStarting(WEIGHTS_URL);
    await expect(integrity.verificationNeedOf(WEIGHTS_URL)).resolves.toBe(
      'flagged'
    );
    await integrity.noteModelLoadSettled();
    await expect(integrity.verificationNeedOf(WEIGHTS_URL)).resolves.toBe(
      'due'
    );

    expect(mockBlobUtilLoads).toBe(0);
  });

  it('judges a file of the wrong size damaged without loading it', async () => {
    putWeightsOnDisk(PUBLISHED_SIZE - 1);

    await expect(integrity.checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'damaged'
    );

    expect(mockBlobUtilLoads).toBe(0);
  });

  it('loads it once the file has to be hashed, and hashes the local path', async () => {
    putWeightsOnDisk(PUBLISHED_SIZE);

    await expect(
      integrity.checkDownloadedModelFile(WEIGHTS_URL, { ignoreRecord: true })
    ).resolves.toBe('intact');
    await integrity.checkDownloadedModelFile(WEIGHTS_URL, {
      ignoreRecord: true,
    });

    expect(mockBlobUtilLoads).toBe(1);
    expect(mockHash).toHaveBeenCalledWith(
      weightsUri.replace(/^file:\/\//, ''),
      'sha256'
    );
  });

  it('reports a different hash as damaged', async () => {
    putWeightsOnDisk(PUBLISHED_SIZE);
    mockHash.mockResolvedValue('0'.repeat(64));

    await expect(integrity.checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'damaged'
    );
  });

  it('leaves the file unknown, not damaged, when react-native-blob-util cannot load', async () => {
    jest.doMock('react-native-blob-util', () => {
      throw new Error('native module missing');
    });
    putWeightsOnDisk(PUBLISHED_SIZE);

    await expect(integrity.checkDownloadedModelFile(WEIGHTS_URL)).resolves.toBe(
      'unknown'
    );
  });
});
