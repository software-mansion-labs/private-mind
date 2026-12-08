import {
  cpuinfoEvidence,
  hwcapEvidence,
  lacksLseAtomicsGiven,
  type CpuEvidence,
} from '../utils/cpuSupport';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  ...jest.requireActual('../__mocks__/react-native-fs'),
  readFile: jest.fn(),
}));

jest.mock('../modules/cpu-features', () => ({
  readLseAtomicsFromHwcap: jest.fn(),
}));

const core = (index: number, features: string, part: string) =>
  [
    `processor\t: ${index}`,
    'BogoMIPS\t: 38.40',
    `Features\t: ${features}`,
    'CPU implementer\t: 0x41',
    'CPU architecture: 8',
    'CPU variant\t: 0x0',
    `CPU part\t: ${part}`,
    'CPU revision\t: 4',
    '',
  ].join('\n');

const ARMV80 = 'fp asimd evtstrm aes pmull sha1 sha2 crc32 cpuid';
const ARMV82 =
  'fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics fphp asimdhp cpuid asimdrdm lrcpc dcpop asimddp';
const ARMV92 =
  'fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics fphp asimdhp cpuid asimdrdm jscvt fcma lrcpc dcpop sha3 sm3 sm4 asimddp sha512 asimdfhm dit uscat ilrcpc flagm ssbs sb paca pacg dcpodp flagm2 frint i8mm bf16 bti';
const KRYO_265_GOLD = '0x800';
const KRYO_265_SILVER = '0x801';

const snapdragon680 = [0, 1, 2, 3, 4, 5, 6, 7]
  .map((index) =>
    core(index, ARMV80, index < 4 ? KRYO_265_GOLD : KRYO_265_SILVER)
  )
  .join('\n');

const snapdragon8Gen3 = [0, 1, 2, 3, 4, 5, 6, 7]
  .map((index) => core(index, ARMV92, index < 2 ? '0xd80' : '0xd81'))
  .join('\n');

const singleFeaturesLine = (features: string) =>
  [
    'Processor\t: AArch64 Processor rev 4 (aarch64)',
    'processor\t: 0',
    'processor\t: 1',
    'processor\t: 2',
    'processor\t: 3',
    `Features\t: ${features}`,
    'CPU implementer\t: 0x51',
    'CPU architecture: 8',
    `CPU part\t: ${KRYO_265_SILVER}`,
    '',
    'Hardware\t: Qualcomm Technologies, Inc KHAJE',
    '',
  ].join('\n');

describe('what /proc/cpuinfo says about LSE atomics', () => {
  it('rejects a Snapdragon 680/685, whose Kryo 265 cores are ARMv8.0', () => {
    expect(cpuinfoEvidence(snapdragon680)).toBe('unsupported');
  });

  it('accepts a modern phone, whose every core lists atomics', () => {
    expect(cpuinfoEvidence(snapdragon8Gen3)).toBe('supported');
  });

  it('accepts an ARMv8.2 Cortex-A55/A76 phone', () => {
    const cortexA55A76 = [0, 1, 2, 3, 4, 5, 6, 7]
      .map((index) => core(index, ARMV82, index < 6 ? '0xd05' : '0xd0b'))
      .join('\n');
    expect(cpuinfoEvidence(cortexA55A76)).toBe('supported');
  });

  it('rejects a CPU where only some cores list atomics', () => {
    const mixed = core(0, ARMV82, '0xd05') + '\n' + core(1, ARMV80, '0xd03');
    expect(cpuinfoEvidence(mixed)).toBe('unsupported');
  });

  it('does not mistake a feature that merely contains the word for atomics', () => {
    expect(cpuinfoEvidence(core(0, `${ARMV80} noatomics`, '0xd03'))).toBe(
      'unsupported'
    );
  });

  it('reads the older format with one Features line for all cores', () => {
    expect(cpuinfoEvidence(singleFeaturesLine(ARMV80))).toBe('unsupported');
    expect(cpuinfoEvidence(singleFeaturesLine(ARMV82))).toBe('supported');
  });

  it('reads Windows line endings', () => {
    expect(cpuinfoEvidence(snapdragon680.replace(/\n/g, '\r\n'))).toBe(
      'unsupported'
    );
    expect(cpuinfoEvidence(snapdragon8Gen3.replace(/\n/g, '\r\n'))).toBe(
      'supported'
    );
  });

  it('reads spaces instead of tabs, indentation and a lowercase label', () => {
    expect(cpuinfoEvidence(`  features   :  ${ARMV80}  \n`)).toBe(
      'unsupported'
    );
    expect(cpuinfoEvidence(`FEATURES: ${ARMV82.toUpperCase()}\n`)).toBe(
      'supported'
    );
  });

  it('rejects a Features line left empty', () => {
    expect(cpuinfoEvidence('processor\t: 0\nFeatures\t:\n')).toBe(
      'unsupported'
    );
  });

  it('does not know when cpuinfo is empty', () => {
    expect(cpuinfoEvidence('')).toBe('unknown');
  });

  it('does not know when the kernel lists cores but no Features', () => {
    const hidden =
      'processor\t: 0\nBogoMIPS\t: 38.40\nprocessor\t: 1\nBogoMIPS\t: 38.40\n';
    expect(cpuinfoEvidence(hidden)).toBe('unknown');
  });

  it('accepts an x86 emulator, whose cpuinfo has flags instead of Features', () => {
    const x86 =
      'processor\t: 0\nvendor_id\t: GenuineIntel\nflags\t\t: fpu vme de pse\n';
    expect(cpuinfoEvidence(x86)).toBe('supported');
  });
});

describe('what AT_HWCAP says about LSE atomics', () => {
  it.each([
    ['present', 'supported'],
    ['absent', 'unsupported'],
    ['not-arm64', 'supported'],
    ['unknown', 'unknown'],
  ] as const)('reads %s as %s', (atomics, evidence) => {
    expect(hwcapEvidence(atomics)).toBe(evidence);
  });
});

describe('whether a CPU lacks LSE atomics, given both readings', () => {
  it.each([
    ['supported', 'unsupported', false],
    ['supported', 'unknown', false],
    ['unsupported', 'supported', true],
    ['unsupported', 'unknown', true],
    ['unknown', 'supported', false],
    ['unknown', 'unsupported', true],
    ['unknown', 'unknown', true],
  ] as [CpuEvidence, CpuEvidence, boolean][])(
    'AT_HWCAP %s, cpuinfo %s: lacks them = %s',
    (hwcap, cpuinfo, lacks) => {
      expect(lacksLseAtomicsGiven(hwcap, cpuinfo)).toBe(lacks);
    }
  );
});

describe('cpuLacksLseAtomics on a phone', () => {
  const detectOn = (
    os: string,
    hwcap: string,
    cpuinfo: () => Promise<string>
  ) => {
    jest.resetModules();
    (require('react-native').Platform as { OS: string }).OS = os;
    const readLseAtomicsFromHwcap = require('../modules/cpu-features')
      .readLseAtomicsFromHwcap as jest.Mock;
    const readFile = require('@dr.pogodin/react-native-fs')
      .readFile as jest.Mock;
    readLseAtomicsFromHwcap.mockReturnValue(hwcap);
    readFile.mockImplementation(cpuinfo);
    const { cpuLacksLseAtomics } = require('../utils/cpuSupport') as {
      cpuLacksLseAtomics: () => Promise<boolean>;
    };
    return { cpuLacksLseAtomics, readFile, readLseAtomicsFromHwcap };
  };

  const unreadable = () => Promise.reject(new Error('EACCES'));
  const contents = (text: string) => () => Promise.resolve(text);

  it('refuses a Snapdragon 680 when only cpuinfo can be read', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      'unknown',
      contents(snapdragon680)
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('refuses when cpuinfo cannot be read and AT_HWCAP is unavailable', async () => {
    const { cpuLacksLseAtomics } = detectOn('android', 'unknown', unreadable);
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('refuses when cpuinfo is empty and AT_HWCAP is unavailable', async () => {
    const { cpuLacksLseAtomics } = detectOn('android', 'unknown', contents(''));
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('refuses when reading cpuinfo throws before it even starts', async () => {
    const { cpuLacksLseAtomics } = detectOn('android', 'unknown', () => {
      throw new TypeError('readFile is not a function');
    });
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('refuses a phone whose kernel reports no atomics in AT_HWCAP, whatever cpuinfo says', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      'absent',
      contents(snapdragon8Gen3)
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('lets a modern phone in when only cpuinfo can be read', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      'unknown',
      contents(snapdragon8Gen3)
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
  });

  it('lets a phone with atomics in AT_HWCAP in even when cpuinfo cannot be read', async () => {
    const { cpuLacksLseAtomics } = detectOn('android', 'present', unreadable);
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
  });

  it('lets a phone with atomics in AT_HWCAP in even when cpuinfo looks like ARMv8.0', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      'present',
      contents(snapdragon680)
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
  });

  it('lets an x86_64 emulator in', async () => {
    const { cpuLacksLseAtomics } = detectOn('android', 'not-arm64', unreadable);
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
  });

  it('never refuses an iPhone and reads nothing there', async () => {
    const { cpuLacksLseAtomics, readFile, readLseAtomicsFromHwcap } = detectOn(
      'ios',
      'unknown',
      unreadable
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
    expect(readFile).not.toHaveBeenCalled();
    expect(readLseAtomicsFromHwcap).not.toHaveBeenCalled();
  });

  it('reads the CPU once per launch', async () => {
    const { cpuLacksLseAtomics, readFile, readLseAtomicsFromHwcap } = detectOn(
      'android',
      'unknown',
      contents(snapdragon8Gen3)
    );
    await cpuLacksLseAtomics();
    await cpuLacksLseAtomics();
    expect(readFile).toHaveBeenCalledTimes(1);
    expect(readLseAtomicsFromHwcap).toHaveBeenCalledTimes(1);
  });
});
