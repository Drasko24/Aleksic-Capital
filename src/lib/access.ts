// Registar nivoa pristupa (plan §5). SVAKA ruta (page, route handler, metadata ruta) i svaka Server Action mora biti
// ovdje, inače pada tests/auth/access-matrix.test.ts (nova ruta bez deklarisanog nivoa). Test ne vjeruje deklaraciji:
// za svaki nivo stvarno izvršava operaciju kao gost, admin, owner, deaktiviran i istekao korisnik.
//   public  – bez prijave
//   admin   – owner i admin
//   owner   – samo owner
//   self    – štiti se sama (Better Auth endpointi); ima poseban test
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
  '/health': 'public', // healthcheck (deploy): 200/503 bez detalja
  '/media/[...path]': 'public',
  '/adminSs': 'public',
  '/pozivnica': 'public',
  '/zaboravljena-lozinka': 'public',
  '/reset-lozinke': 'public',
  '/api/invitations/accept': 'public',
  '/api/password/request': 'public',
  '/api/password/reset': 'public',
  '/admin': 'admin',
  '/admin/nekretnine/nova': 'admin',
  '/admin/nekretnine/[id]': 'admin',
  '/admin/nekretnine/[id]/pregled': 'admin',
  '/admin/tim': 'owner',
  '/admin/audit': 'owner',
  '/admin/nalog': 'admin',
  '/api/admin/photos': 'admin',
  '/api/auth/[...all]': 'self',
};

/** Server Actions: `<putanja fajla>#<export>`. */
export const ACTION_ACCESS: Record<string, AccessLevel> = {
  'src/app/admin/actions.ts#signOutAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#createPropertyAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#createDraftAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#updatePropertyAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#publishPropertyAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#archivePropertyAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#setAvailabilityAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#setFeaturedAction': 'admin',
  'src/app/admin/nekretnine/actions.ts#deletePropertyAction': 'admin',
  'src/app/admin/nekretnine/photo-actions.ts#reorderPhotosAction': 'admin',
  'src/app/admin/nekretnine/photo-actions.ts#setCoverAction': 'admin',
  'src/app/admin/nekretnine/photo-actions.ts#deletePhotoAction': 'admin',
  'src/app/admin/tim/actions.ts#inviteAction': 'owner',
  'src/app/admin/tim/actions.ts#resendInvitationAction': 'owner',
  'src/app/admin/tim/actions.ts#revokeInvitationAction': 'owner',
  'src/app/admin/tim/actions.ts#deactivateMemberAction': 'owner',
  'src/app/admin/tim/actions.ts#activateMemberAction': 'owner',
  'src/app/admin/tim/actions.ts#changeRoleAction': 'owner',
  'src/app/admin/tim/actions.ts#renameMemberAction': 'owner',
  'src/app/admin/tim/actions.ts#deleteMemberAction': 'owner', // ownerAction; nedostajalo u matrici (dev b46e9a1)
};
