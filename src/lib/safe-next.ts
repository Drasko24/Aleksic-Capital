/** Samo interne putanje admin dijela; sve ostalo (uključujući //host i apsolutne URL-ove) ide na /admin. */
export function safeNext(next: string | undefined): string {
  return next && /^\/admin(\/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*$/.test(next) ? next : '/admin';
}

