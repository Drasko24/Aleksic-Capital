import type { TransactionType } from '@/lib/properties/types';

/**
 * Price chips for the homepage search. Every chip is a maximum price except the last
 * one of each list, which is a minimum ("800+ €"). Monthly rent and purchase price use
 * different scales, so the lists are never mixed.
 */
export interface BudgetChip {
  amount: number;
  /** `max` → "up to this amount"; `min` → "this amount and above". */
  bound: 'max' | 'min';
}

export const BUDGET_CHIPS: Record<TransactionType, BudgetChip[]> = {
  rent: [
    { amount: 300, bound: 'max' },
    { amount: 350, bound: 'max' },
    { amount: 450, bound: 'max' },
    { amount: 600, bound: 'max' },
    { amount: 800, bound: 'min' },
  ],
  sale: [
    { amount: 80000, bound: 'max' },
    { amount: 120000, bound: 'max' },
    { amount: 180000, bound: 'max' },
    { amount: 250000, bound: 'min' },
  ],
};

/** Offer type whose price chips are shown for a catalog scope ("Sve" shows rental prices). */
export const budgetTransactionFor = (scope: TransactionType | 'all'): TransactionType =>
  scope === 'sale' ? 'sale' : 'rent';
