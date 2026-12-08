// Registar nivoa pristupa (plan §5). SVAKA ruta (page, route handler, metadata ruta) i svaka Server Action mora biti
// ovdje, inače pada tests/auth/access-matrix.test.ts (nova ruta bez deklarisanog nivoa). Test ne vjeruje deklaraciji:
// za svaki nivo stvarno izvršava operaciju kao gost, admin, owner, deaktiviran i istekao korisnik.
//   public  – bez prijave
//   admin   – owner i admin
//   owner   – samo owner
//   self    – štiti se sama (Better Auth endpointi, token-gated test helper); ima poseban test
export type AccessLevel = 'public' | 'admin' | 'owner' | 'self';

/** Ključ je URL obrazac iz strukture `src/app` (dinamički segmenti u zagradama). */
export const ROUTE_ACCESS: Record<string, AccessLevel> = {
  '/': 'public',
  '/prodaja': 'public',
  '/izdavanje': 'public',
  '/nekretnine': 'public',
  '/nekretnine/[slug]': 'public',
  '/o-nama': 'public',
  '/kontakt': 'public',
  '/sacuvano': 'public',
  '/tim/[slug]': 'public',
  '/robots.txt': 'public',
  '/icon.svg': 'public',
  '/sitemap.xml': 'public',
  '/api/nekretnine': 'public',
  '/media/[...path]': 'public',
  '/prijava': 'public',
  '/admin': 'admin',
  '/admin/tim': 'owner',
  '/api/admin/photos': 'admin',
  '/api/auth/[...all]': 'self',
  '/api/test-helpers/invalidate': 'self',
};

/** Server Actions: `<putanja fajla>#<export>`. */
export const ACTION_ACCESS: Record<string, AccessLevel> = {
  'src/app/admin/actions.ts#signOutAction': 'admin',
};
