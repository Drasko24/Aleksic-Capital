'use client';

import { usePathname } from 'next/navigation';

/**
 * Hides the global header/footer on isolated design-concept preview routes
 * (/koncepti/*), which render their own header variants. Remove together with
 * the preview routes once a concept is approved.
 */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith('/koncepti')) return null;
  return <>{children}</>;
}
