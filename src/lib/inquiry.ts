import { agency } from '@/config/agency';

export interface InquiryInput {
  name: string;
  email: string;
  phone: string;
  message: string;
  topic?: string;
  /** Optional, only for buying / renting inquiries. */
  location?: string;
  budget?: string;
  propertyTitle?: string;
  propertyUrl?: string;
}

export type InquiryField = 'name' | 'email' | 'phone' | 'message';
export type InquiryErrors = Partial<Record<InquiryField, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+()\d\s/-]{6,20}$/;

export function validateInquiry(input: InquiryInput): InquiryErrors {
  const errors: InquiryErrors = {};
  if (input.name.trim().length < 2) errors.name = 'Unesite ime i prezime.';
  if (!input.email.trim()) errors.email = 'Unesite e-mail adresu.';
  else if (!EMAIL.test(input.email.trim())) errors.email = 'E-mail adresa nije ispravna, npr. ime@primjer.me.';
  if (input.phone.trim() && !PHONE.test(input.phone.trim())) errors.phone = 'Broj telefona nije ispravan, npr. +382 67 123 456.';
  if (input.message.trim().length < 10) errors.message = 'Poruka treba da sadrži najmanje 10 znakova.';
  return errors;
}

/**
 * How an inquiry can actually be delivered right now.
 * - 'email': opens the visitor's e-mail client addressed to the agency (honest, no backend).
 * - 'unavailable': no verified channel yet — the UI says so; it never fakes success.
 * Replace with an API route (e.g. 'api') once a backend/email service is authorised.
 */
export type InquiryChannel = { kind: 'email'; address: string } | { kind: 'unavailable' };

export function getInquiryChannel(): InquiryChannel {
  return agency.contact.email ? { kind: 'email', address: agency.contact.email } : { kind: 'unavailable' };
}

export function buildMailto(address: string, input: InquiryInput): string {
  const subject = input.propertyTitle ? `Upit: ${input.propertyTitle}` : `Upit sa sajta${input.topic ? ` — ${input.topic}` : ''}`;
  const lines = [
    input.message.trim(),
    '',
    `Ime i prezime: ${input.name.trim()}`,
    `E-mail: ${input.email.trim()}`,
    input.phone.trim() ? `Telefon: ${input.phone.trim()}` : null,
    input.location?.trim() ? `Željena lokacija: ${input.location.trim()}` : null,
    input.budget?.trim() ? `Budžet: ${input.budget.trim()}` : null,
    input.propertyUrl ? `Oglas: ${input.propertyUrl}` : null,
  ].filter((l): l is string => l !== null);
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
}
