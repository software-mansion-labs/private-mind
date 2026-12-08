import { readFile } from '@dr.pogodin/react-native-fs';
import { Platform } from 'react-native';
import { UNSUPPORTED_CPU_REFUSAL } from '../constants/cpu-support';
import {
  readLseAtomicsFromHwcap,
  type LseAtomics,
} from '../modules/cpu-features';

// TEMPORARY FIX (#437 A2): react-native-executorch 0.10.4 ships a libexecutorch.so
// with LSE atomics that crash ARMv8.0 CPUs (SIGILL). Remove this whole check once
// RNE ships a build that runs on those CPUs: this file, modules/cpu-features,
// utils/gatedExecutorch.ts, store/cpuSupportStore.ts,
// hooks/useUnsupportedCpuNotice.ts, constants/cpu-support.ts, the gate in
// llmStore.loadModel and the 'cpu-unsupported' send refusal.

export type CpuEvidence = 'supported' | 'unsupported' | 'unknown';

const CPUINFO_PATH = '/proc/cpuinfo';
const LINE_BREAK = /\r?\n/;
const FEATURES_LINE = /^\s*features\s*:(.*)$/i;
const X86_FLAGS_LINE = /^\s*flags\s*:/i;
const LSE_ATOMICS_FLAG = 'atomics';

const listsLseAtomics = (flags: string) =>
  flags.trim().toLowerCase().split(/\s+/).includes(LSE_ATOMICS_FLAG);

export const cpuinfoEvidence = (cpuinfo: string): CpuEvidence => {
  const lines = cpuinfo.split(LINE_BREAK);
  const features = lines
    .map((line) => FEATURES_LINE.exec(line)?.[1])
    .filter((flags): flags is string => flags !== undefined);
  if (features.length > 0) {
    return features.every(listsLseAtomics) ? 'supported' : 'unsupported';
  }
  return lines.some((line) => X86_FLAGS_LINE.test(line))
    ? 'supported'
    : 'unknown';
};

const HWCAP_EVIDENCE: Record<LseAtomics, CpuEvidence> = {
  'present': 'supported',
  'not-arm64': 'supported',
  'absent': 'unsupported',
  'unknown': 'unknown',
};

export const hwcapEvidence = (atomics: LseAtomics): CpuEvidence =>
  HWCAP_EVIDENCE[atomics];

export const lacksLseAtomicsGiven = (
  hwcap: CpuEvidence,
  cpuinfo: CpuEvidence
): boolean => {
  if (hwcap !== 'unknown') return hwcap === 'unsupported';
  return cpuinfo !== 'supported';
};

const readCpuinfoEvidence = async (): Promise<CpuEvidence> => {
  try {
    return cpuinfoEvidence(await readFile(CPUINFO_PATH, 'utf8'));
  } catch {
    return 'unknown';
  }
};

const detectLacksLseAtomics = async (): Promise<boolean> =>
  lacksLseAtomicsGiven(
    hwcapEvidence(readLseAtomicsFromHwcap()),
    await readCpuinfoEvidence()
  );

let lacksLseAtomics: Promise<boolean> | null = null;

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
