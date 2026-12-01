import type { Price } from './properties/types';
import { messages } from '@/i18n';

/** Groups thousands with a dot, as used in Montenegro: 185000 → "185.000". */
export function formatNumber(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "185.000 €" or "650 €/mj."; null → "Cijena na upit". */
export function formatPrice(price: Price | null): string {
  if (!price) return messages.property.priceOnRequest;
  const base = `${formatNumber(price.amount)} €`;
  return price.period === 'month' ? `${base}${messages.property.perMonthSuffix}` : base;
}

export function formatPricePerSquareMetre(price: Price | null, area: number): string | null {
  if (!price || price.period === 'month' || area <= 0) return null;
  return `${formatNumber(price.amount / area)} €/m²`;
}

export function formatArea(area: number): string {
  return `${formatNumber(area)} m²`;
}

const MONTHS = [
  'januara', 'februara', 'marta', 'aprila', 'maja', 'juna',
  'jula', 'avgusta', 'septembra', 'oktobra', 'novembra', 'decembra',
];

/** "1. decembra 2026." */
export function formatDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return `${date.getUTCDate()}. ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}.`;
}

/** Montenegrin plural forms: 1 nekretnina, 2–4 nekretnine, 5+ nekretnina (11–14 → nekretnina). */
export function plural(count: number, forms: readonly [one: string, few: string, many: string]): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}
