'use client';
import { useEffect, useState } from 'react';

/**
 * Token iz fragmenta linka (`#t=<43 znaka>`). Fragment se ne šalje serveru ni u Referer; odmah po čitanju se uklanja iz
 * adresne trake (istorija, snimci ekrana). `undefined` = još nije pročitano, `null` = nema ispravnog tokena.
 */
export function useFragmentToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const m = /^#t=([A-Za-z0-9_-]{43})$/.exec(window.location.hash);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window.location nije dostupan pri renderu na serveru
    setToken(m ? m[1]! : null);
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  return token;
}
