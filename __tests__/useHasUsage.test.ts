import { renderHook, waitFor } from '@testing-library/react-native';
import { useHasUsage } from '../hooks/useHasUsage';
import { loadUsageTotals } from '../database/usageStatsRepository';
import { EMPTY_USAGE_TOTALS } from '../utils/usageStats';

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => ({}),
}));

jest.mock('../database/usageStatsRepository', () => ({
  loadUsageTotals: jest.fn(),
}));

const mockLoad = loadUsageTotals as jest.Mock;

describe('useHasUsage', () => {
  it('stays false while nothing has been generated', async () => {
    mockLoad.mockResolvedValue(EMPTY_USAGE_TOTALS);
    const { result } = renderHook(() => useHasUsage());
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });

  it('turns true once a single counted token exists', async () => {
    mockLoad.mockResolvedValue({ ...EMPTY_USAGE_TOTALS, countedTokens: 1 });
    const { result } = renderHook(() => useHasUsage());
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('counts answers estimated from chats written before the counter existed', async () => {
    mockLoad.mockResolvedValue({
      ...EMPTY_USAGE_TOTALS,
      estimatedTokens: 120,
    });
    const { result } = renderHook(() => useHasUsage());
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('stays false when the stats cannot be read', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockLoad.mockRejectedValue(new Error('db closed'));
    const { result } = renderHook(() => useHasUsage());
    await waitFor(() => expect(console.warn).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });
});
