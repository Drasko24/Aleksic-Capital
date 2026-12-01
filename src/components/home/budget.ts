import type { TransactionType } from '@/lib/properties/types';

/** Budget presets shared by the homepage search and catalog filters. */
export const BUDGET_PRESETS: Record<TransactionType, number[]> = {
  sale: [100000, 150000, 200000, 300000, 500000],
  rent: [400, 500, 700, 1000, 1500],
};
