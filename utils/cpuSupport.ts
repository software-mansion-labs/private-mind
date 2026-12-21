import { readFile } from '@dr.pogodin/react-native-fs';
import { Platform } from 'react-native';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';

// TEMPORARY FIX (#437 A2): react-native-executorch 0.10.4 ships a libexecutorch.so
// with LSE atomics that crash ARMv8.0 CPUs (SIGILL). Remove this whole check once
// RNE ships a build that runs on those CPUs: this file, utils/gatedExecutorch.ts,
// store/cpuSupportStore.ts, hooks/useUnsupportedCpuNotice.ts,
// constants/cpu-support.ts, the gate in llmStore.loadModel and the
// 'cpu-unsupported' send refusal.

export type CpuEvidence = 'supported' | 'unsupported' | 'unknown';

const CPUINFO_PATH = '/proc/cpuinfo';
const LINE_BREAK = /\r?\n/;
const FEATURES_LINE = /^\s*features\s*:(.*)$/i;
const CPU_IMPLEMENTER_LINE = /^\s*cpu implementer\s*:\s*(\S+)/i;
const CPU_PART_LINE = /^\s*cpu part\s*:\s*(\S+)/i;
const X86_FLAGS_LINE = /^\s*flags\s*:/i;
const LSE_ATOMICS_FLAG = 'atomics';

const ARMV80_CORES = new Set([
  '0x41:0xd02',
  '0x41:0xd03',
  '0x41:0xd04',
  '0x41:0xd07',
  '0x41:0xd08',
  '0x41:0xd09',
  '0x51:0x201',
  '0x51:0x205',
  '0x51:0x211',
  '0x51:0x800',
  '0x51:0x801',
  '0x53:0x001',
  '0x53:0x002',
]);

const REFUSE_ON_EVIDENCE: Record<CpuEvidence, boolean> = {
  supported: false,
  unsupported: true,
  unknown: false,
};

const listsLseAtomics = (flags: string) =>
  flags.trim().toLowerCase().split(/\s+/).includes(LSE_ATOMICS_FLAG);

const featuresEvidence = (features: string[]): CpuEvidence =>
  features.every(listsLseAtomics) ? 'supported' : 'unsupported';

const coresIn = (lines: string[]): string[] => {
  let implementer = '';
  return lines.flatMap((line) => {
    const implementerMatch = CPU_IMPLEMENTER_LINE.exec(line);
    if (implementerMatch) implementer = implementerMatch[1].toLowerCase();
    const part = CPU_PART_LINE.exec(line)?.[1].toLowerCase();
    return part ? [`${implementer}:${part}`] : [];
  });
};

const coresEvidence = (cores: string[]): CpuEvidence =>
  cores.some((core) => ARMV80_CORES.has(core)) ? 'unsupported' : 'supported';

export const cpuinfoEvidence = (cpuinfo: string): CpuEvidence => {
  const lines = cpuinfo.split(LINE_BREAK);
  const features = lines
    .map((line) => FEATURES_LINE.exec(line)?.[1])
    .filter((flags): flags is string => flags !== undefined);
  if (features.length > 0) return featuresEvidence(features);
  const cores = coresIn(lines);
  if (cores.length > 0) return coresEvidence(cores);
  if (lines.some((line) => X86_FLAGS_LINE.test(line))) return 'supported';
  return 'unknown';
};

export const refusesOnEvidence = (evidence: CpuEvidence): boolean =>
  REFUSE_ON_EVIDENCE[evidence];

const readCpuinfoEvidence = async (): Promise<CpuEvidence> => {
  try {
    return cpuinfoEvidence(await readFile(CPUINFO_PATH, 'utf8'));
  } catch {
    return 'unknown';
  }
};

let lacksLseAtomics: Promise<boolean> | null = null;

const detectLacksLseAtomics = async (): Promise<boolean> => {
  const evidence = await readCpuinfoEvidence();
  if (evidence === 'unknown') lacksLseAtomics = null;
  return refusesOnEvidence(evidence);
};

export const cpuLacksLseAtomics = (): Promise<boolean> => {
  if (Platform.OS !== 'android') return Promise.resolve(false);
  lacksLseAtomics ??= detectLacksLseAtomics();
  return lacksLseAtomics;
};

export class UnsupportedCpuError extends Error {
  constructor() {
    super(UNSUPPORTED_CPU_REFUSAL);
    this.name = 'UnsupportedCpuError';
  }
}

export const isUnsupportedCpuError = (
  error: unknown
): error is UnsupportedCpuError => error instanceof UnsupportedCpuError;

export const refuseOnUnsupportedCpu = async (): Promise<void> => {
  if (await cpuLacksLseAtomics()) throw new UnsupportedCpuError();
};
