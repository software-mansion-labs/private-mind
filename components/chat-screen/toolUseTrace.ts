import type { ToolUseStat } from '../../database/chatRepository';
import type { Row } from './webSearchTrace';

const OUTCOME_SUFFIX: Partial<Record<ToolUseStat['status'], string>> = {
  error: ' (failed)',
  cancelled: ' (cancelled)',
};

const describeUse = (use: ToolUseStat): string =>
  use.argument ? `${use.label}: ${use.argument}` : use.label;

export const toolUseTitle = (uses: ToolUseStat[]): string => {
  const running = uses.find((use) => use.status === 'running');
  if (running) return `${describeUse(running)}…`;
  if (uses.length === 1) {
    return `${describeUse(uses[0])}${OUTCOME_SUFFIX[uses[0].status] ?? ''}`;
  }
  return `Used ${uses.length} tools`;
};

const rowOf = (use: ToolUseStat, index: number): Row => {
  const key = `${use.name}-${index}`;
  const label = describeUse(use);
  switch (use.status) {
    case 'error':
      return { type: 'note', key, label: `${label} — failed`, tone: 'warn' };
    case 'cancelled':
      return {
        type: 'note',
        key,
        label: `${label} — cancelled`,
        tone: 'muted',
      };
    case 'running':
      return { type: 'step', key, label, active: true };
    case 'ok':
      return { type: 'step', key, label, done: true };
  }
};

export const toolUseRows = (uses: ToolUseStat[]): Row[] => uses.map(rowOf);
