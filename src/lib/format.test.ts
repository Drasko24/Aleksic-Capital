import { describe, expect, it } from 'vitest';
import { formatArea, formatDate, formatPrice, formatPricePerSquareMetre, plural } from './format';

describe('format', () => {
  it('formats prices in Montenegrin style', () => {
    expect(formatPrice({ amount: 185000, currency: 'EUR' })).toBe('185.000 €');
    expect(formatPrice({ amount: 650, currency: 'EUR', period: 'month' })).toBe('650 €/mj.');
    expect(formatPrice(null)).toBe('Cijena na upit');
  });

  it('computes price per m² for sales only', () => {
    expect(formatPricePerSquareMetre({ amount: 172000, currency: 'EUR' }, 74)).toBe('2.324 €/m²');
    expect(formatPricePerSquareMetre({ amount: 650, currency: 'EUR', period: 'month' }, 50)).toBeNull();
  });

  it('formats area and dates', () => {
    expect(formatArea(1250)).toBe('1.250 m²');
    expect(formatDate('2026-12-01')).toBe('1. decembra 2026.');
  });

  it('applies Montenegrin plural rules', () => {
    const forms = ['stan', 'stana', 'stanova'] as const;
    expect([1, 2, 4, 5, 11, 12, 21, 22, 25].map((n) => plural(n, forms))).toEqual([
      'stan', 'stana', 'stana', 'stanova', 'stanova', 'stanova', 'stan', 'stana', 'stanova',
    ]);
  });
});
