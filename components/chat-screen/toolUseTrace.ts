import type { ToolAccess, ToolUseStat } from '../../database/chatRepository';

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

export const missingAccessOf = (uses: ToolUseStat[]): ToolAccess[] => [
  ...new Set(uses.flatMap((use) => (use.access ? [use.access] : []))),
];

export const toolSheetTitle = (uses: ToolUseStat[]): string => {
  if (uses.some((use) => use.status === 'running')) return 'Using tools…';
  return uses.length === 1
    ? 'Tool used for this answer'
    : `${uses.length} tools used for this answer`;
};
