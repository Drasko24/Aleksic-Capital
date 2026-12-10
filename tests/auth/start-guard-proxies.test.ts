// Nalaz 7: produkcija odbija start bez TRUSTED_PROXIES, osim izričite lokalne dev/test konfiguracije.
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { assertProxyConfig, runStartGuard } from '@/lib/server/start-guard';
import { TEST_SECRET } from '../helpers/next-server';
import { testUrls } from '../db/guard';

const prod = { NODE_ENV: 'production', BETTER_AUTH_URL: 'https://aleksic.example', SMTP_HOST: 'smtp.example' };

describe('start:lan izuzetak: samo localhost ili privatni LAN IPv4 literal', () => {
  it('privatna LAN adresa prolazi uz izričite zastavice; domena i javna IP ne', () => {
    for (const url of ['http://192.168.1.23:3000', 'http://10.0.0.5:3000', 'http://172.20.1.2:3000']) {
      expect(() => assertProxyConfig({ ...prod, BETTER_AUTH_URL: url, AC_ALLOW_NO_TRUSTED_PROXIES: '1' }), url).not.toThrow();
      expect(() => assertProxyConfig({ ...prod, BETTER_AUTH_URL: url }), url).toThrow(/TRUSTED_PROXIES/); // bez zastavice i dalje odbijeno
    }
    for (const url of ['http://8.8.8.8:3000', 'http://172.32.0.1:3000', 'http://192.168.1.23.evil.me', 'http://x@evil.me', 'https://aleksic.example']) {
      expect(() => assertProxyConfig({ ...prod, BETTER_AUTH_URL: url, AC_ALLOW_NO_TRUSTED_PROXIES: '1' }), url).toThrow(/TRUSTED_PROXIES/);
    }
  });
});

describe('assertProxyConfig', () => {
  it('produkcija bez TRUSTED_PROXIES: greška; prazno i razmaci takođe', () => {
    expect(() => assertProxyConfig({ ...prod })).toThrow(/TRUSTED_PROXIES/);
    expect(() => assertProxyConfig({ ...prod, TRUSTED_PROXIES: ' , ' })).toThrow(/TRUSTED_PROXIES/);
  });
  it('produkcija sa ispravnim TRUSTED_PROXIES prolazi; neispravan unos baca', () => {
    expect(() => assertProxyConfig({ ...prod, TRUSTED_PROXIES: '10.0.0.0/8,172.18.0.2' })).not.toThrow();
    expect(() => assertProxyConfig({ ...prod, TRUSTED_PROXIES: 'nije-ip' })).toThrow();
  });
  it('izričiti opt-out radi SAMO uz lokalni BETTER_AUTH_URL', () => {
    expect(() => assertProxyConfig({ ...prod, BETTER_AUTH_URL: 'http://localhost:3000', AC_ALLOW_NO_TRUSTED_PROXIES: '1' })).not.toThrow();
    expect(() => assertProxyConfig({ ...prod, AC_ALLOW_NO_TRUSTED_PROXIES: '1' })).toThrow(/TRUSTED_PROXIES/);
    expect(() => assertProxyConfig({ ...prod, BETTER_AUTH_URL: 'http://localhost.evil.me', AC_ALLOW_NO_TRUSTED_PROXIES: '1' })).toThrow();
  });
  it('dev i test (NODE_ENV != production) ne traže ništa', () => {
    expect(() => assertProxyConfig({ NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertProxyConfig({})).not.toThrow();
  });
  it('runStartGuard zove exit(1) sa porukom', () => {
    const codes: number[] = [];
    runStartGuard(((c: number) => (codes.push(c), undefined as never)), { ...prod });
    expect(codes).toEqual([1]);
  });
});

describe('stvaran `next start` u produkciji', () => {
  const run = (env: Record<string, string>) =>
    new Promise<{ code: number | null; out: string }>((resolve) => {
      const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', env.PORT!, '-H', '127.0.0.1'], {
        env: { ...process.env, NODE_ENV: 'production', NEXT_DIST_DIR: '.next-test', DATABASE_URL: testUrls().app, BETTER_AUTH_SECRET: TEST_SECRET, SMTP_HOST: 'smtp.example', TRUSTED_PROXIES: '', AC_ALLOW_NO_TRUSTED_PROXIES: '', AC_ALLOW_LOCAL_SMTP: '', ...env },
      });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
      const t = setTimeout(() => child.kill('SIGKILL'), 15_000);
      child.on('exit', (code) => (clearTimeout(t), resolve({ code, out })));
      const poll = setInterval(async () => {
        if (await fetch(`http://127.0.0.1:${env.PORT}/robots.txt`).then((r) => r.ok, () => false)) child.kill('SIGTERM');
      }, 300);
      child.on('exit', () => clearInterval(poll));
    });

  it('bez TRUSTED_PROXIES se ne pokreće; sa njim (ili lokalnim opt-out) se pokreće', async () => {
    const refused = await run({ PORT: '3435', BETTER_AUTH_URL: 'https://aleksic.example' });
    expect(refused.code).not.toBe(0);
    expect(refused.out).toMatch(/TRUSTED_PROXIES u produkciji/);
    const ok = await run({ PORT: '3436', BETTER_AUTH_URL: 'https://aleksic.example', TRUSTED_PROXIES: '10.0.0.0/8' });
    expect(ok.out).not.toMatch(/Start odbijen/);
    const local = await run({ PORT: '3437', BETTER_AUTH_URL: 'http://localhost:3437', AC_ALLOW_NO_TRUSTED_PROXIES: '1' });
    expect(local.out).not.toMatch(/Start odbijen/);
  }, 60_000);
});
