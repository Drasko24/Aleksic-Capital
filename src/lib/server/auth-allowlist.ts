// Deny-by-default za HTTP površinu Better Autha (nalazi 6 i 8): kroz `/api/auth/*` prolazi SAMO ono što front-end stvarno
// zove. Sve ostalo (uključujući rute koje buduća verzija Better Autha doda) je 404 prije nego što zahtjev stigne do
// biblioteke. Serverski pozivi (`auth.api.getSession`, `signOut` iz Server Actions) ne idu kroz HTTP i nisu pogođeni.
// Novu rutu dodaje samo ovaj spisak, uz test koji nabraja sve izložene rute (tests/security/auth-allowlist.test.ts).
export const AUTH_HTTP_ALLOWLIST: readonly { method: 'POST' | 'GET'; path: string }[] = [
  { method: 'POST', path: '/api/auth/sign-in/email' }, // LoginForm
  { method: 'POST', path: '/api/auth/change-password' }, // ChangePasswordForm
];

/** Tačno poklapanje metode i putanje (bez normalizacije: trailing slash, velika slova i kodirani znakovi nisu dozvoljeni). */
export function isAllowedAuthRoute(method: string, pathname: string): boolean {
  return AUTH_HTTP_ALLOWLIST.some((r) => r.method === method && r.path === pathname);
}
