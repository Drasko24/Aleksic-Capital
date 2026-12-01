/**
 * Agency configuration — the single source of truth for business information.
 *
 * STATUS: TEMPORARY. Only the agency name and the Instagram profile are verified
 * (public Instagram profile "Aleksić Capital", @aleksic_capital.me).
 * Every `null` value is intentionally unknown and is hidden by the UI.
 * Fill these in when the client supplies official information — no component
 * changes are needed.
 */

export interface Owner {
  name: string;
  role: string;
  /** Paragraphs of biography supplied by the client. */
  bio: string[];
  /** Portrait under /public/images/team/, supplied by the client. */
  photo: { src: string; width: number; height: number; alt: string } | null;
  phone?: string;
  email?: string;
}

export interface AgencyConfig {
  name: string;
  /** Short wordmark parts used until the real logo is supplied. */
  wordmark: { primary: string; secondary: string };
  /** Official logo file under /public (SVG preferred). Null → text wordmark. */
  logo: { src: string; width: number; height: number } | null;
  legalName: string | null;
  registrationNumber: string | null;
  contact: {
    phone: string | null;
    /** Digits only with country code, e.g. 38267000000, for WhatsApp/Viber links. */
    whatsapp: string | null;
    viber: string | null;
    email: string | null;
    address: string | null;
    workingHours: string | null;
  };
  social: { label: string; href: string; handle: string }[];
  owners: Owner[];
  /** True while the site shows demonstration listings and temporary copy. */
  demoMode: boolean;
}

export const agency: AgencyConfig = {
  name: 'Aleksić Capital',
  wordmark: { primary: 'Aleksić', secondary: 'Capital' },
  logo: null,
  legalName: null,
  registrationNumber: null,
  contact: {
    phone: null,
    whatsapp: null,
    viber: null,
    email: null,
    address: null,
    workingHours: null,
  },
  social: [
    {
      label: 'Instagram',
      href: 'https://www.instagram.com/aleksic_capital.me/',
      handle: '@aleksic_capital.me',
    },
  ],
  owners: [],
  demoMode: true,
};

export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export function hasDirectContact(): boolean {
  const { phone, email, whatsapp, viber } = agency.contact;
  return Boolean(phone || email || whatsapp || viber);
}
