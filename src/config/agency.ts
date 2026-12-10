/**
 * Agency configuration — the single source of truth for business information.
 *
 * Contact details and the team come from the client's docs/AGENCY INFO (December 2026).
 * Legal name / registration number are still unknown.
 * Every `null` value is intentionally unknown and is hidden by the UI.
 * Fill these in when the client supplies official information — no component
 * changes are needed.
 */
import { versioned } from './assets';

export interface TeamMember {
  /** URL segment of the profile page: /tim/[slug]. */
  slug: string;
  name: string;
  role: string;
  /** ISO date (YYYY-MM-DD); the displayed age is computed from it. */
  birthDate: string;
  /** Years of professional experience in real estate, as stated by the member. */
  experienceYears: number;
  /** Paragraphs of biography supplied by the client. */
  bio: string[];
  /** Portrait under /public/images/team/, supplied by the client. */
  photo: {
    src: string;
    width: number;
    height: number;
    alt: string;
    /** Chest-up framing for the About page cards: zoom around the face so heads have the same scale. */
    framing?: { scale: number; x: string; y: string };
  };
}

export interface AgencyConfig {
  name: string;
  /** Short wordmark parts used until the real logo is supplied. */
  wordmark: { primary: string; secondary: string };
  /**
   * Official logo under /public as a monochrome alpha mask (opaque = ink).
   * Rendered with CSS `mask-image`, so it takes the surrounding text colour.
   * Null → text wordmark.
   */
  logo: { src: string; width: number; height: number } | null;
  legalName: string | null;
  registrationNumber: string | null;
  contact: {
    /** Display format, e.g. "068 881 885". Empty → no phone shown. */
    phones: string[];
    /** Digits only with country code, e.g. 38267000000. Several numbers are used in rotation. */
    whatsapp: string[];
    viber: string[];
    email: string | null;
    address: string | null;
    workingHours: string | null;
    /** Verified office coordinates for the homepage map. Null → no map is shown. */
    coordinates: { lat: number; lng: number } | null;
  };
  social: { label: string; href: string; handle: string }[];
  team: TeamMember[];
  /** True while the site shows demonstration listings and temporary copy. */
  demoMode: boolean;
}

const teamMembers: TeamMember[] = [
  {
    slug: 'ivan-aleksic-1',
    name: 'Ivan Aleksić',
    role: 'Specijalista građanskog prava',
    birthDate: '2002-02-22',
    experienceYears: 2,
    bio: [
      'Rođen sam 22. februara 2002. godine u Nikšiću, gdje sam završio osnovno obrazovanje, kao i srednju Ekonomsko-ugostiteljsku školu, na pravno-administrativnom smjeru.',
      'Svoje akademsko obrazovanje nastavio sam 2021. godine na Pravnom fakultetu Univerziteta Crne Gore, na kojem sam diplomirao 2025. godine. Iste godine upisao sam dvogodišnje master studije na građanskopravnom smjeru. Trenutno nosim zvanje specijaliste građanskog prava i student sam pete godine studija.',
      'Tokom dvije godine profesionalnog angažmana u oblasti prometa nekretnina stekao sam praktična znanja i iskustvo, sa posebnim fokusom na prodaju nekretnina i vođenje cjelokupnog procesa – od prvog kontakta sa klijentom do uspješne realizacije prodaje.',
      'Spoj pravnog obrazovanja i praktičnog iskustva omogućava mi da tržištu nekretnina pristupam sa posebnom pažnjom prema pravnoj sigurnosti, transparentnosti i zaštiti interesa klijenata.',
      'Naše poslovanje temelji se na profesionalnosti, odgovornosti, ažurnosti, preciznosti i individualnoj posvećenosti svakom klijentu. Vjerujemo da uspješno poslovanje u svijetu nekretnina ne podrazumijeva samo realizaciju transakcije, već i izgradnju dugoročnog povjerenja i kvalitetnih poslovnih odnosa.',
      'Naš cilj je da svakom klijentu pružimo pouzdanu podršku, stručan pristup i sigurnost tokom svih faza kupoprodajnog procesa.',
    ],
    photo: {
      src: versioned('/images/team/ivan-aleksic-1.webp'),
      width: 1086,
      height: 1448,
      alt: 'Portret: Ivan Aleksić, specijalista građanskog prava',
      framing: { scale: 1.3, x: '53%', y: '14%' },
    },
  },
  {
    slug: 'ivan-aleksic-2',
    name: 'Ivan Aleksić',
    role: 'Diplomirani pravnik',
    birthDate: '2002-07-07',
    experienceYears: 3,
    bio: [
      'Rođen sam 7. jula 2002. godine u Nikšiću. Po struci sam diplomirani pravnik, a svoje profesionalno iskustvo već tri godine gradim u oblasti poslovanja sa nekretninama.',
      'Kroz dosadašnji rad razvio sam sposobnost razumijevanja potreba klijenata, efikasne organizacije poslovnih aktivnosti i sistematičnog pristupa administrativnim procesima. Svakodnevni angažman u ovoj oblasti omogućio mi je da unaprijedim svoje komunikacione vještine i steknem praktičan uvid u dinamiku poslovanja na tržištu nekretnina.',
      'Pravno obrazovanje predstavlja značajan temelj mog profesionalnog razvoja, omogućavajući mi da poslovnim izazovima pristupam analitički, promišljeno i sa posebnom pažnjom prema detaljima.',
      'U radu me karakterišu dosljednost, pouzdanost, sistematičnost i inicijativa. Posebnu važnost pridajem jasnoj i otvorenoj komunikaciji, kvalitetnoj organizaciji i efikasnom izvršavanju preuzetih obaveza.',
      'Kontinuirano sticanje novih znanja i unapređivanje profesionalnih kompetencija smatram sastavnim dijelom uspješnog poslovanja. Moja ambicija je da kroz predan rad, razumijevanje individualnih potreba i kvalitetnu saradnju doprinesem stvaranju pozitivnog iskustva za svakog klijenta.',
    ],
    photo: {
      src: versioned('/images/team/ivan-aleksic-2.webp'),
      width: 1086,
      height: 1448,
      alt: 'Portret: Ivan Aleksić, diplomirani pravnik',
      framing: { scale: 1, x: '46%', y: '20%' },
    },
  },
];

/** Age in full years on the given date. */
export function ageOn(birthDate: string, today: Date = new Date()): number {
  const b = new Date(`${birthDate}T00:00:00Z`);
  let age = today.getUTCFullYear() - b.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < b.getUTCMonth() ||
    (today.getUTCMonth() === b.getUTCMonth() && today.getUTCDate() < b.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export const agency: AgencyConfig = {
  name: 'Aleksić Capital',
  wordmark: { primary: 'Aleksić', secondary: 'Capital' },
  // Generated from docs/assets/raw/logo.png by scripts/prepare-logo.mjs.
  logo: { src: versioned('/images/brand/logo-mask.png'), width: 506, height: 500 },
  legalName: 'Aleksić Capital',
  registrationNumber: null,
  contact: {
    phones: ['068 881 885', '068 881 886'],
    whatsapp: ['38268881885', '38268881886'],
    viber: ['38268881885', '38268881886'],
    email: 'aleksiccapital@gmail.com',
    address: 'Iva Vizina bb, Podgorica',
    workingHours: 'Pon – Sub, 08:00–16:00',
    coordinates: { lat: 42.4296312, lng: 19.2360286 },
  },
  social: [
    {
      label: 'Instagram',
      href: 'https://www.instagram.com/aleksic_capital.me/',
      handle: '@aleksic_capital.me',
    },
  ],
  team: teamMembers,
  demoMode: true,
};

export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export function hasDirectContact(): boolean {
  const { phones, email, whatsapp, viber } = agency.contact;
  return Boolean(phones.length > 0 || email || whatsapp.length > 0 || viber.length > 0);
}
