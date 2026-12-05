/**
 * Image cache-busting. Images under /images are cached for 30 days in production, so a
 * replaced file that keeps its name would otherwise stay stale in browsers and in the
 * Next.js image cache. Bump IMAGE_VERSION whenever any photograph is replaced (or after
 * re-running `npm run images:hero`): every local image URL changes to `?v=<version>`.
 */
export const IMAGE_VERSION = '2';

export const versioned = (path: string) => `${path}?v=${IMAGE_VERSION}`;
