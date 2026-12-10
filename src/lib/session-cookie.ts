/** Imena kolačića sesije (prefiks `ac`, Better Auth). Samo prisustvo; validacija je uvijek server-side (authz.ts). */
export const SESSION_COOKIE_NAMES = ['ac.session_token', '__Secure-ac.session_token'] as const;
