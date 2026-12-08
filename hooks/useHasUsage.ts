import { useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { loadUsageTotals } from '../database/usageStatsRepository';
import { summarizeUsage } from '../utils/usageStats';

export const useHasUsage = (): boolean => {
  const db = useSQLiteContext();
  const [hasUsage, setHasUsage] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadUsageTotals(db)
      .then((totals) => {
        if (!cancelled) setHasUsage(summarizeUsage(totals).tokens > 0);
      })
      .catch((error) => console.warn('Loading usage stats failed:', error));
    return () => {
      cancelled = true;
    };
  }, [db]);

  return hasUsage;
};
