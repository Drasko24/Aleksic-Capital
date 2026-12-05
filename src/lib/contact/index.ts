import { agency } from '@/config/agency';

export interface ContactAction {
  kind: 'phone' | 'email' | 'whatsapp';
  label: string;
  href: string;
  external?: boolean;
}

/**
 * Direct contact actions about one listing, built only from channels configured in
 * src/config/agency.ts. Returns an empty list while no channel is verified — the UI
 * then links to the inquiry form instead of inventing a number or address.
 */
export function listingContactActions(listing: { title: string; reference?: string; url: string }): ContactAction[] {
  const { phones, email, whatsapp } = agency.contact;
  const phone = phones[0];
  const subject = `Upit za nekretninu${listing.reference ? ` ${listing.reference}` : ''} — ${listing.title}`;
  const text = `Pozdrav, zanima me nekretnina „${listing.title}". ${listing.url}`;
  const actions: ContactAction[] = [];
  if (phone) actions.push({ kind: 'phone', label: 'Pozovi', href: `tel:${phone.replace(/[^\d+]/g, '')}` });
  if (email) {
    actions.push({
      kind: 'email',
      label: 'Email',
      href: `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`,
    });
  }
  if (whatsapp[0]) {
    actions.push({
      kind: 'whatsapp',
      label: 'WhatsApp',
      href: `https://wa.me/${whatsapp[0]}?text=${encodeURIComponent(text)}`,
      external: true,
    });
  }
  return actions;
}
