import { z } from 'zod';

// zod 4 pri učitavanju proba `new Function` (JIT); pod CSP-om bez 'unsafe-eval' to je prijavljeni prekršaj. JIT nam ne treba.
z.config({ jitless: true });

// Validacija unosa admin forme oglasa (plan §6). Granice odgovaraju CHECK-ovima u src/db/schema.ts i tipovima kolona
// (smallint, numeric(8,2), bigint u centima); loš unos daje poruke po poljima, nikad grešku servera.
// Modul je čist (bez servera i baze), pa ga koriste i forma i testovi.

export const TRANSACTIONS = ['sale', 'rent'] as const;
export const KINDS = ['apartment', 'studio', 'penthouse', 'duplex', 'house', 'commercial', 'land'] as const;
export const STRUCTURES = ['studio', 'one-bedroom', 'two-bedroom', 'three-bedroom', 'four-plus'] as const;
export const FURNISHINGS = ['furnished', 'semi-furnished', 'unfurnished'] as const;
export const AVAILABILITIES = ['available', 'reserved', 'sold', 'rented'] as const;
export const AMENITIES = [
  'terrace', 'balcony', 'sea-view', 'elevator', 'parking', 'garage', 'air-conditioning', 'central-heating',
  'underfloor-heating', 'storage', 'new-build', 'pets-allowed', 'near-beach', 'video-surveillance',
] as const;

/** Najviše istaknutih oglasa (plan §4, CHECK u transakciji uz zaključavanje). */
export const MAX_FEATURED = 6;

/** Gornje granice. Cijena u eurima (cijeli broj); u bazi bigint centi (×100), sigurno ispod 9·10^15. */
export const LIMITS = {
  title: { min: 3, max: 140 },
  summary: { min: 10, max: 300 },
  paragraph: 2000,
  paragraphs: 20,
  text: 120,
  note: 200,
  reference: 40,
  slug: 120,
  priceEur: 1_000_000_000,
  area: 100_000, // numeric(8,2) staje do 999999.99
  smallint: 32_767,
  distanceM: 1_000_000,
} as const;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/; // = property_slug_format_check
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Prazan string iz forme = „nije uneseno“. */
const blank = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const num = (v: unknown) => {
  const b = blank(v);
  if (typeof b !== 'string') return b;
  const n = Number(b.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : b; // ne-broj ostaje string pa zod javlja grešku tipa
};
const optional = <T extends z.ZodType>(s: T) => z.preprocess(blank, s.optional());
const optInt = (min: number, max: number) => z.preprocess(num, z.number().int().min(min).max(max).optional());
const optText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const optDecimal = (min: number, max: number, minExclusive = false) =>
  z.preprocess(
    num,
    z
      .number()
      .min(min)
      .max(max)
      .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Najviše dvije decimale.')
      .refine((n) => !minExclusive || n > min, 'Vrijednost mora biti veća od nule.')
      .optional(),
  );

const bool = z.preprocess((v) => v === true || v === 'on' || v === 'true' || v === '1', z.boolean());

export const propertyInputSchema = z
  .object({
    title: z.string().trim().min(LIMITS.title.min, 'Naslov je prekratak.').max(LIMITS.title.max, 'Naslov je predugačak.'),
    summary: z.string().trim().min(LIMITS.summary.min, 'Sažetak je prekratak.').max(LIMITS.summary.max, 'Sažetak je predugačak.'),
    description: z.array(z.string().trim().min(1).max(LIMITS.paragraph, 'Pasus je predugačak.')).max(LIMITS.paragraphs, 'Previše pasusa.'),
    slug: optional(z.string().trim().max(LIMITS.slug).regex(SLUG, 'Slug smije imati samo mala slova bez dijakritika, brojeve i crtice.')),
    reference: optText(LIMITS.reference),
    transaction: z.enum(TRANSACTIONS, { message: 'Izaberite vrstu ponude.' }),
    kind: z.enum(KINDS, { message: 'Izaberite tip nekretnine.' }),
    structure: z.enum(STRUCTURES, { message: 'Izaberite strukturu.' }),
    city: z.string().min(1, 'Izaberite grad.'),
    district: optText(LIMITS.text),
    locationNote: optText(LIMITS.note),
    distanceToCenterM: optInt(0, LIMITS.distanceM),
    price: optInt(0, LIMITS.priceEur),
    priceNegotiable: bool,
    deposit: optInt(0, LIMITS.priceEur),
    area: z.preprocess(num, z.number('Površina je obavezna.').gt(0, 'Površina mora biti veća od nule.').max(LIMITS.area).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Najviše dvije decimale.')),
    terraceArea: optDecimal(0, LIMITS.area),
    bedrooms: optInt(0, 100),
    bathrooms: optInt(0, 100),
    floor: optInt(-10, LIMITS.smallint),
    totalFloors: optInt(0, LIMITS.smallint),
    yearBuilt: optInt(1800, 2100), // = property_year_built_check
    furnishing: z.preprocess(blank, z.enum(FURNISHINGS).optional()),
    heating: optText(LIMITS.text),
    orientation: optText(LIMITS.text),
    joinery: optText(LIMITS.text),
    energyClass: z.preprocess(blank, z.string().trim().regex(/^[A-G]\+?$/, 'Energetski razred je od A do G.').optional()),
    parkingSpaces: optInt(0, 1000),
    availableFrom: z.preprocess(blank, z.string().regex(ISO_DATE, 'Datum je u obliku GGGG-MM-DD.').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Neispravan datum.').optional()),
    minimumLeaseMonths: optInt(1, 1000),
    amenities: z.array(z.enum(AMENITIES)).max(AMENITIES.length),
    agentSlug: optText(LIMITS.text),
  })
  .strict()
  .superRefine((v, ctx) => {
    const add = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.floor !== undefined && v.totalFloors !== undefined && v.floor > v.totalFloors) add('floor', 'Sprat ne može biti viši od ukupnog broja spratova.'); // property_floor_check
    if (v.transaction === 'sale') {
      // property_rent_fields_check
      if (v.deposit !== undefined) add('deposit', 'Depozit se unosi samo za izdavanje.');
      if (v.availableFrom !== undefined) add('availableFrom', 'Datum useljenja se unosi samo za izdavanje.');
      if (v.minimumLeaseMonths !== undefined) add('minimumLeaseMonths', 'Minimalni zakup se unosi samo za izdavanje.');
    }
    if (new Set(v.amenities).size !== v.amenities.length) add('amenities', 'Sadržaji se ponavljaju.');
  });

export type PropertyInput = z.infer<typeof propertyInputSchema>;
export type FieldErrors = Partial<Record<string, string>>;

/** Skup polja koja forma šalje; sve ostalo je „nepoznato polje“ i odbija se (`.strict()`). */
const SKIP_PREFIX = '$ACTION';

/** FormData → sirovi objekat: `amenities` je lista, `description` pasusi odvojeni praznim redom, ostalo string. */
export function formToRaw(form: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith(SKIP_PREFIX)) continue;
    if (key === 'amenities') raw.amenities = form.getAll(key).map(String);
    else if (key === 'description') raw.description = splitParagraphs(String(form.get(key) ?? ''));
    else {
      const v = form.get(key);
      raw[key] = typeof v === 'string' ? v : '';
    }
  }
  raw.amenities ??= [];
  raw.description ??= [];
  // Nepotvrđena kvačica se ne šalje; „nije uneseno“ je false.
  if (!('priceNegotiable' in raw)) raw.priceNegotiable = false;
  return raw;
}

export const splitParagraphs = (text: string) =>
  text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

export type ParseResult = { ok: true; value: PropertyInput } | { ok: false; errors: FieldErrors; message: string };

const NON_FIELD = '_form';

/** NUL (`\u0000`) ne može u Postgres text kolone (greška servera); odbija se kao greška unosa. */
function nulFields(raw: unknown): string[] {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>)
    .filter(([, v]) => (typeof v === 'string' && v.includes('\u0000')) || (Array.isArray(v) && v.some((x) => typeof x === 'string' && x.includes('\u0000'))))
    .map(([k]) => k);
}

export function parsePropertyInput(raw: unknown, ctx: { cities: readonly string[]; agents: readonly string[] }): ParseResult {
  const nul = nulFields(raw);
  if (nul.length) return { ok: false, errors: Object.fromEntries(nul.map((k) => [k, 'Nedozvoljen znak u tekstu.'])), message: 'Provjerite označena polja.' };
  const parsed = propertyInputSchema.safeParse(raw);
  const errors: FieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issue.code === 'unrecognized_keys') {
        for (const k of issue.keys) errors[k] ??= 'Nepoznato polje.';
        continue;
      }
      const key = String(issue.path[0] ?? NON_FIELD);
      errors[key] ??= issue.message === 'Invalid input' || /expected/i.test(issue.message) ? 'Neispravna vrijednost.' : issue.message;
    }
    return { ok: false, errors, message: 'Provjerite označena polja.' };
  }
  const v = parsed.data;
  if (!ctx.cities.includes(v.city)) errors.city = 'Izaberite grad iz liste.';
  if (v.agentSlug !== undefined && !ctx.agents.includes(v.agentSlug)) errors.agentSlug = 'Izaberite člana tima iz liste.';
  if (Object.keys(errors).length) return { ok: false, errors, message: 'Provjerite označena polja.' };
  return { ok: true, value: v };
}

/** Naslov → slug (crnogorska latinica: č ć š ž đ → c c s z dj). */
export function slugify(title: string): string {
  const s = title
    .toLowerCase()
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LIMITS.slug)
    .replace(/-+$/g, '');
  return s || 'oglas';
}

// ---- Prelazi statusa i uslovi objave (plan §2.6, §6) -------------------------------------------------------------------
export type Publication = 'draft' | 'published' | 'archived';

/** draft→published, published→archived, archived→published. Sve ostalo je zabranjeno (nema vraćanja u draft). */
export const PUBLICATION_TRANSITIONS: Record<Publication, readonly Publication[]> = {
  draft: ['published'],
  published: ['archived'],
  archived: ['published'],
};

export const canTransition = (from: Publication, to: Publication) => PUBLICATION_TRANSITIONS[from].includes(to);

/** `sold` samo za prodaju, `rented` samo za izdavanje. */
export const availabilityAllowed = (transaction: 'sale' | 'rent', availability: (typeof AVAILABILITIES)[number]) =>
  !(availability === 'sold' && transaction !== 'sale') && !(availability === 'rented' && transaction !== 'rent');

export interface PublishFacts {
  title: string;
  kind: string;
  transaction: string;
  city: string;
  area: number | null;
  imageCount: number;
}

/** Razlozi zbog kojih objava nije dozvoljena; prazna lista = može. Isti uslovi se provjeravaju u formi i u Actionu. */
export function publicationBlockers(f: PublishFacts): string[] {
  const out: string[] = [];
  if (!f.title.trim()) out.push('Naslov je obavezan.');
  if (!f.kind) out.push('Tip nekretnine je obavezan.');
  if (!f.transaction) out.push('Vrsta ponude je obavezna.');
  if (!f.city) out.push('Grad je obavezan.');
  if (!(typeof f.area === 'number' && f.area > 0)) out.push('Površina je obavezna.');
  if (f.imageCount < 1) out.push('Potrebna je najmanje jedna fotografija.');
  return out;
}
