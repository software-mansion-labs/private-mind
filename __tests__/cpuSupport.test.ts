import {
  cpuinfoEvidence,
  refusesOnEvidence,
  type CpuEvidence,
} from '../utils/cpuSupport';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  ...jest.requireActual('../__mocks__/react-native-fs'),
  readFile: jest.fn(),
}));

const ARM = '0x41';
const QUALCOMM = '0x51';

const core = (
  index: number,
  features: string,
  implementer: string,
  part: string
) =>
  [
    `processor\t: ${index}`,
    'BogoMIPS\t: 38.40',
    `Features\t: ${features}`,
    `CPU implementer\t: ${implementer}`,
    'CPU architecture: 8',
    'CPU variant\t: 0x0',
    `CPU part\t: ${part}`,
    'CPU revision\t: 4',
    '',
  ].join('\n');

const withoutFeatures = (cpuinfo: string) =>
  cpuinfo
    .split('\n')
    .filter((line) => !line.startsWith('Features'))
    .join('\n');

const ARMV80 = 'fp asimd evtstrm aes pmull sha1 sha2 crc32 cpuid';
const ARMV82 =
  'fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics fphp asimdhp cpuid asimdrdm lrcpc dcpop asimddp';
const ARMV92 =
  'fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics fphp asimdhp cpuid asimdrdm jscvt fcma lrcpc dcpop sha3 sm3 sm4 asimddp sha512 asimdfhm dit uscat ilrcpc flagm ssbs sb paca pacg dcpodp flagm2 frint i8mm bf16 bti';
const KRYO_265_GOLD = '0x800';
const KRYO_265_SILVER = '0x801';
const CORTEX_A53 = '0xd03';
const CORTEX_A55 = '0xd05';
const CORTEX_A73 = '0xd09';
const CORTEX_A76 = '0xd0b';

const eightCores = (
  features: string,
  implementer: string,
  big: string,
  little: string
) =>
  [0, 1, 2, 3, 4, 5, 6, 7]
    .map((index) =>
      core(index, features, implementer, index < 4 ? big : little)
    )
    .join('\n');

const snapdragon680 = eightCores(
  ARMV80,
  QUALCOMM,
  KRYO_265_GOLD,
  KRYO_265_SILVER
);
const helioP35 = eightCores(ARMV80, ARM, CORTEX_A53, CORTEX_A53);
const kirin710 = eightCores(ARMV80, ARM, CORTEX_A73, CORTEX_A53);
const snapdragon8Gen3 = eightCores(ARMV92, ARM, '0xd80', '0xd81');
const cortexA55A76 = eightCores(ARMV82, ARM, CORTEX_A76, CORTEX_A55);

const singleFeaturesLine = (features: string, part: string) =>
  [
    'Processor\t: AArch64 Processor rev 4 (aarch64)',
    'processor\t: 0',
    'processor\t: 1',
    'processor\t: 2',
    'processor\t: 3',
    `Features\t: ${features}`,
    `CPU implementer\t: ${QUALCOMM}`,
    'CPU architecture: 8',
    `CPU part\t: ${part}`,
    '',
    'Hardware\t: Qualcomm Technologies, Inc KHAJE',
    '',
  ].join('\n');

describe('what /proc/cpuinfo says about LSE atomics', () => {
  it.each([
    ['Snapdragon 680/685 (Kryo 265)', snapdragon680],
    ['Helio P35 (Cortex-A53)', helioP35],
    ['Kirin 710 (Cortex-A73 + A53)', kirin710],
  ])('rejects a %s, whose cores are ARMv8.0', (_, cpuinfo) => {
    expect(cpuinfoEvidence(cpuinfo)).toBe('unsupported');
  });

  it.each([
    ['Snapdragon 8 Gen 3', snapdragon8Gen3],
    ['Cortex-A76 + A55', cortexA55A76],
  ])('accepts a %s, whose every core lists atomics', (_, cpuinfo) => {
    expect(cpuinfoEvidence(cpuinfo)).toBe('supported');
  });

  it('rejects a CPU where only some cores list atomics', () => {
    const mixed =
      core(0, ARMV82, ARM, CORTEX_A55) +
      '\n' +
      core(1, ARMV80, ARM, CORTEX_A53);
    expect(cpuinfoEvidence(mixed)).toBe('unsupported');
  });

  it('does not mistake a feature that merely contains the word for atomics', () => {
    expect(
      cpuinfoEvidence(core(0, `${ARMV80} noatomics`, ARM, CORTEX_A53))
    ).toBe('unsupported');
  });

  it('trusts the Features line over the core it names', () => {
    expect(cpuinfoEvidence(core(0, ARMV82, ARM, CORTEX_A53))).toBe('supported');
  });

  it('reads the older format with one Features line for all cores', () => {
    expect(cpuinfoEvidence(singleFeaturesLine(ARMV80, KRYO_265_SILVER))).toBe(
      'unsupported'
    );
    expect(cpuinfoEvidence(singleFeaturesLine(ARMV82, '0x803'))).toBe(
      'supported'
    );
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

  describe('when the kernel lists cores but no Features', () => {
    it.each([
      ['Snapdragon 680/685', snapdragon680],
      ['Helio P35', helioP35],
      ['Kirin 710', kirin710],
    ])('rejects a %s by its ARMv8.0 cores', (_, cpuinfo) => {
      expect(cpuinfoEvidence(withoutFeatures(cpuinfo))).toBe('unsupported');
    });

    it('rejects a single ARMv8.0 core among newer ones', () => {
      const mixed =
        core(0, ARMV82, ARM, CORTEX_A76) +
        '\n' +
        core(1, ARMV82, QUALCOMM, KRYO_265_SILVER);
      expect(cpuinfoEvidence(withoutFeatures(mixed))).toBe('unsupported');
    });

    it.each([
      ['Snapdragon 8 Gen 3', snapdragon8Gen3],
      ['Cortex-A76 + A55', cortexA55A76],
    ])('accepts a %s, whose cores all came after ARMv8.0', (_, cpuinfo) => {
      expect(cpuinfoEvidence(withoutFeatures(cpuinfo))).toBe('supported');
    });

    it('does not read a Cortex-A53 part number from another implementer as one', () => {
      expect(
        cpuinfoEvidence(withoutFeatures(core(0, '', '0x48', CORTEX_A53)))
      ).toBe('supported');
    });
  });

  it.each([
    ['empty', ''],
    ['only processor numbers', 'processor\t: 0\nprocessor\t: 1\n'],
    ['unrelated text', 'Permission denied\n'],
  ])('does not know when cpuinfo holds %s', (_, cpuinfo) => {
    expect(cpuinfoEvidence(cpuinfo)).toBe('unknown');
  });

  it('accepts an x86 emulator, whose cpuinfo has flags instead of Features', () => {
    const x86 =
      'processor\t: 0\nvendor_id\t: GenuineIntel\nflags\t\t: fpu vme de pse\n';
    expect(cpuinfoEvidence(x86)).toBe('supported');
  });
});

describe('what the gate does with the evidence', () => {
  it.each([
    ['supported', false],
    ['unsupported', true],
    ['unknown', false],
  ] as [CpuEvidence, boolean][])('%s: refuses = %s', (evidence, refuses) => {
    expect(refusesOnEvidence(evidence)).toBe(refuses);
  });
});

describe('cpuLacksLseAtomics on a phone', () => {
  const detectOn = (os: string, ...reads: (() => Promise<string>)[]) => {
    jest.resetModules();
    (require('react-native').Platform as { OS: string }).OS = os;
    const readFile = require('@dr.pogodin/react-native-fs')
      .readFile as jest.Mock;
    readFile.mockReset();
    for (const read of reads) readFile.mockImplementationOnce(read);
    const { cpuLacksLseAtomics } = require('../utils/cpuSupport') as {
      cpuLacksLseAtomics: () => Promise<boolean>;
    };
    return { cpuLacksLseAtomics, readFile };
  };

  const unreadable = () => Promise.reject(new Error('EACCES'));
  const contents = (text: string) => () => Promise.resolve(text);

  it('refuses a Snapdragon 680', async () => {
    const { cpuLacksLseAtomics } = detectOn('android', contents(snapdragon680));
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('refuses a Snapdragon 680 written with Windows line endings', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      contents(snapdragon680.replace(/\n/g, '\r\n'))
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('refuses a Snapdragon 680 whose kernel prints no Features', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      contents(withoutFeatures(snapdragon680))
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
  });

  it('lets a modern phone in', async () => {
    const { cpuLacksLseAtomics } = detectOn(
      'android',
      contents(snapdragon8Gen3)
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
  });

  it.each([
    ['cannot be read', unreadable],
    ['is empty', contents('')],
    [
      'throws before reading starts',
      () => {
        throw new TypeError('readFile is not a function');
      },
    ],
  ])(
    'does not lock a phone out when cpuinfo %s',
    async (_, read: () => Promise<string>) => {
      const { cpuLacksLseAtomics } = detectOn('android', read);
      await expect(cpuLacksLseAtomics()).resolves.toBe(false);
    }
  );

  it('reads again after a read that told nothing, and then refuses an ARMv8.0 phone', async () => {
    const { cpuLacksLseAtomics, readFile } = detectOn(
      'android',
      unreadable,
      contents(snapdragon680)
    );
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
    await expect(cpuLacksLseAtomics()).resolves.toBe(true);
    expect(readFile).toHaveBeenCalledTimes(2);
  });

  it('reads the CPU once per launch once it has an answer', async () => {
    const { cpuLacksLseAtomics, readFile } = detectOn(
      'android',
      contents(snapdragon8Gen3)
    );
    await cpuLacksLseAtomics();
    await cpuLacksLseAtomics();
    expect(readFile).toHaveBeenCalledTimes(1);
  });

  it('never refuses an iPhone and reads nothing there', async () => {
    const { cpuLacksLseAtomics, readFile } = detectOn('ios', unreadable);
    await expect(cpuLacksLseAtomics()).resolves.toBe(false);
    expect(readFile).not.toHaveBeenCalled();
  });
});
