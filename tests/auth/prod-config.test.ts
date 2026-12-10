// Produkcijska konfiguracija (docs/deploy.md): ispravan skup prolazi start-guard, a svaka opasna varijanta ga obara.
// Ovdje se NE pokreće server: sama provjera je funkcija start-guard-a (isti kod kao pri pokretanju u instrumentation.ts).
import { describe, expect, it } from 'vitest';
import { assertProxyConfig } from '@/lib/server/start-guard';
import { assertMailConfig } from '@/lib/server/mail';
import { clientIpFrom, parseTrustedProxies } from '@/lib/server/client-ip';

const prod = {
  NODE_ENV: 'production',
  BETTER_AUTH_URL: 'https://beta.aleksiccapital.me',
  TRUSTED_PROXIES: '172.30.2.10,172.30.0.10',
  SMTP_HOST: 'smtp-relay.brevo.com',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
};

describe('start-guard sa produkcijskim skupom', () => {
  it('beta konfiguracija prolazi', () => {
    expect(() => assertMailConfig(prod)).not.toThrow();
    expect(() => assertProxyConfig(prod)).not.toThrow();
  });
  it.each(['', 'localhost', '127.0.0.1', 'mailpit', '::1'])('SMTP_HOST "%s" obara start', (host) => {
    expect(() => assertMailConfig({ ...prod, SMTP_HOST: host })).toThrow(/SMTP_HOST/);
  });
  it('bez TRUSTED_PROXIES obara start', () => {
    expect(() => assertProxyConfig({ ...prod, TRUSTED_PROXIES: '' })).toThrow(/TRUSTED_PROXIES/);
    expect(() => assertProxyConfig({ ...prod, TRUSTED_PROXIES: undefined })).toThrow(/TRUSTED_PROXIES/);
  });
  it('AC_ALLOW_* ne važe uz javnu domenu (beta ni apex)', () => {
    for (const url of ['https://beta.aleksiccapital.me', 'https://aleksiccapital.me', 'https://www.aleksiccapital.me']) {
      expect(() => assertMailConfig({ ...prod, BETTER_AUTH_URL: url, SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1' })).toThrow(/SMTP_HOST/);
      expect(() => assertProxyConfig({ ...prod, BETTER_AUTH_URL: url, TRUSTED_PROXIES: '', AC_ALLOW_NO_TRUSTED_PROXIES: '1' })).toThrow(/TRUSTED_PROXIES/);
    }
  });
  it('AC_ALLOW_* važe samo uz localhost ili privatni LAN literal', () => {
    expect(() => assertMailConfig({ ...prod, BETTER_AUTH_URL: 'http://localhost:3000', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1' })).not.toThrow();
    expect(() => assertMailConfig({ ...prod, BETTER_AUTH_URL: 'http://localhost.evil.me', SMTP_HOST: 'localhost', AC_ALLOW_LOCAL_SMTP: '1' })).toThrow();
  });
});

describe('lanac edge → web → app: IP klijenta', () => {
  const trusted = parseTrustedProxies(prod.TRUSTED_PROXIES);
  // Edge (prvi hop, bez trusted_proxies) prepisuje klijentsko zaglavlje stvarnom adresom; web dopisuje adresu edge-a.
  it('uobičajen lanac: klijent je prva nepouzdana adresa zdesna', () => {
    expect(clientIpFrom('203.0.113.7, 172.30.0.10', trusted)).toBe('203.0.113.7');
    expect(clientIpFrom('203.0.113.7, 172.30.0.10, 172.30.2.10', trusted)).toBe('203.0.113.7');
  });
  it('lažni X-Forwarded-For sa lijeve strane ne mijenja IP (edge ga je prepisao, a lijevi unosi se ne čitaju)', () => {
    expect(clientIpFrom('1.2.3.4, 203.0.113.7, 172.30.0.10', trusted)).toBe('203.0.113.7');
    expect(clientIpFrom('10.0.0.1, 1.2.3.4, 203.0.113.7, 172.30.0.10', trusted)).toBe('203.0.113.7');
  });
  it('lažni unos koji liči na pouzdan proxy sa lijeve strane se ne preskače unazad', () => {
    expect(clientIpFrom('172.30.0.10, 203.0.113.7, 172.30.0.10', trusted)).toBe('203.0.113.7');
  });
  it('zaglavlje sa samo pouzdanim adresama ili neispravnim unosom nema klijenta (zajednički bucket, ne lažna adresa)', () => {
    expect(clientIpFrom('172.30.0.10', trusted)).toBeNull();
    expect(clientIpFrom('nije-ip, 172.30.0.10', trusted)).toBeNull();
  });
});
