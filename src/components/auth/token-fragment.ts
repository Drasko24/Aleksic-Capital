'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Token iz fragmenta linka (`#t=<43 znaka>`). Fragment se ne šalje serveru ni u Referer; odmah po čitanju se uklanja iz
 * adresne trake (istorija, snimci ekrana). `undefined` = još nije pročitano, `null` = nema ispravnog tokena.
 */
export function useFragmentToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  // Ref preživljava dvostruko izvršavanje efekta (React Strict Mode u dev-u): drugi prolaz više ne vidi fragment jer je
  // prvi već uklonjen, pa bi bez ovoga token bio pregažen sa null.
  const read = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (read.current === undefined) {
      const m = /^#t=([A-Za-z0-9_-]{43})$/.exec(window.location.hash);
      read.current = m ? m[1]! : null;
    }
    setToken(read.current);
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  return token;
}
