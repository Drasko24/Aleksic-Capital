import { BlockList, isIP } from 'node:net';

// IP klijenta se izvodi SAMO iz X-Forwarded-For i SAMO kad su TRUSTED_PROXIES postavljeni (plan §5).
// Next ne dodaje peer adresu u X-Forwarded-For nego je upisuje samo ako zaglavlja nema (base-server.js),
// pa je zaglavlje pouzdano isključivo iza reverse proxyja koji ga postavlja/prepisuje (Caddy bez trusted_proxies
// odbacuje klijentsko). Aplikacija zato ne smije biti dostupna mimo proxyja (mrežno ograničenje, van koda).
// Bez TRUSTED_PROXIES zaglavlja se ignoriše, a rate limit koristi jedan zajednički bucket po putanji.

export interface TrustedProxies {
  readonly entries: string[];
  matches(ip: string): boolean;
}

/** Parsira "ip" ili "ip/prefiks" (IPv4 i IPv6), odvojeno zarezom. Neispravan unos je greška konfiguracije. */
export function parseTrustedProxies(raw: string | undefined): TrustedProxies {
  const entries = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const list = new BlockList();
  for (const entry of entries) {
    const [addr = '', prefix] = entry.split('/');
    const family = isIP(addr);
    if (!family) throw new Error(`TRUSTED_PROXIES: neispravan unos "${entry}"`);
    const type = family === 4 ? 'ipv4' : 'ipv6';
    if (prefix === undefined) list.addAddress(addr, type);
    else {
      const n = Number(prefix);
      if (!/^\d{1,3}$/.test(prefix) || n > (family === 4 ? 32 : 128)) throw new Error(`TRUSTED_PROXIES: neispravan prefiks u "${entry}"`);
      list.addSubnet(addr, n, type);
    }
  }
  return {
    entries,
    matches(ip) {
      const family = isIP(ip);
      return family !== 0 && list.check(ip, family === 4 ? 'ipv4' : 'ipv6');
    },
  };
}

function unmap(ip: string): string {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return m?.[1] ?? ip.toLowerCase();
}

/**
 * Zdesna ulijevo preskače pouzdane proxyje; prvi nepouzdani je klijent. Lijevi (klijentski) unosi se nikad ne
 * koriste mimo toga. null: nema pouzdanog proxyja, prazno zaglavlje ili neispravan unos u lancu.
 */
export function clientIpFrom(forwardedFor: string | null | undefined, trusted: TrustedProxies): string | null {
  if (trusted.entries.length === 0 || !forwardedFor) return null;
  const chain = forwardedFor.split(',').map((s) => unmap(s.trim()));
  for (let i = chain.length - 1; i >= 0; i--) {
    const ip = chain[i]!;
    if (!isIP(ip)) return null;
    if (trusted.matches(ip)) continue;
    return ip;
  }
  return null;
}
