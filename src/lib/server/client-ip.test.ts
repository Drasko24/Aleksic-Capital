import { describe, expect, it } from 'vitest';
import { clientIpFrom, parseTrustedProxies } from './client-ip';

const trusted = (s: string) => parseTrustedProxies(s);

describe('clientIpFrom / TRUSTED_PROXIES', () => {
  it('bez TRUSTED_PROXIES zaglavlje se ignoriše (falsifikovano iz nepouzdanog izvora nema efekta)', () => {
    expect(clientIpFrom('6.6.6.6', trusted(''))).toBeNull();
    expect(clientIpFrom('6.6.6.6, 7.7.7.7', trusted(''))).toBeNull();
    expect(clientIpFrom('6.6.6.6', parseTrustedProxies(undefined))).toBeNull();
  });
  it('jedan proxy: klijent je desni nepouzdani unos', () => {
    expect(clientIpFrom('203.0.113.9', trusted('10.0.0.1'))).toBe('203.0.113.9');
  });
  it('lanac: klijentski (lijevi) unosi se ne koriste, preskaču se samo pouzdani s desna', () => {
    const t = trusted('10.0.0.0/8, 192.168.1.5');
    expect(clientIpFrom('6.6.6.6, 203.0.113.9, 10.1.2.3', t)).toBe('203.0.113.9'); // falsifikovani 6.6.6.6 lijevo
    expect(clientIpFrom('203.0.113.9, 10.1.2.3, 192.168.1.5', t)).toBe('203.0.113.9');
    expect(clientIpFrom('10.1.2.3', t)).toBeNull(); // svi pouzdani: nema klijenta
  });
  it('neispravan unos u lancu ili prazno zaglavlje: null (bez nagađanja)', () => {
    const t = trusted('10.0.0.1');
    expect(clientIpFrom('nije-ip', t)).toBeNull();
    expect(clientIpFrom('203.0.113.9, garbage', t)).toBeNull();
    expect(clientIpFrom('', t)).toBeNull();
    expect(clientIpFrom(null, t)).toBeNull();
  });
  it('IPv6 i IPv4-mapped adrese', () => {
    expect(clientIpFrom('2001:db8::1, ::ffff:10.0.0.1', trusted('10.0.0.0/8'))).toBe('2001:db8::1');
    expect(clientIpFrom('2001:db8::7', trusted('fd00::/8'))).toBe('2001:db8::7');
  });
  it('neispravna konfiguracija je glasna greška', () => {
    expect(() => trusted('nije-ip')).toThrow(/TRUSTED_PROXIES/);
    expect(() => trusted('10.0.0.0/99')).toThrow(/prefiks/);
    expect(() => trusted('10.0.0.0/x')).toThrow(/prefiks/);
  });
});
