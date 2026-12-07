// HIBP je uvijek mokovan (§15.C). Stvaran mrežni poziv: `npm run verify:hibp` (zaseban korak).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { checkHibp, checkLocalRules, validatePassword } from './password-policy';

const PW = 'Zlatna-Obala-7391-kvartal';
const sha = (p: string) => createHash('sha1').update(p).digest('hex').toUpperCase();
const range = (lines: string) => async () => new Response(lines, { status: 200 });
const padding = '0'.repeat(35) + ':0';
const other = 'ABCDEF'.repeat(5) + 'ABCDE' + ':12';

describe('lokalna pravila', () => {
  it('dužina, česte lozinke, sadržaj emaila', () => {
    expect(checkLocalRules('kratka')).toMatchObject({ ok: false, code: 'too_short' });
    expect(checkLocalRules('x'.repeat(129))).toMatchObject({ ok: false, code: 'too_long' });
    expect(checkLocalRules('Password123')).toMatchObject({ ok: false, code: 'common' });
    expect(checkLocalRules('pass-word-1234')).toMatchObject({ ok: true });
    expect(checkLocalRules('xx-marko.petrovic-xx', 'marko.petrovic@agencija.me')).toMatchObject({ ok: false, code: 'contains_email' });
    expect(checkLocalRules(PW, 'marko@agencija.me')).toEqual({ ok: true });
  });
});

describe('HIBP (mokovan)', () => {
  it('kompromitovana lozinka: odbijena', async () => {
    const f = range(`${sha(PW).slice(5)}:3730471\r\n${other}`);
    expect(await checkHibp(PW, { fetchImpl: f as never })).toMatchObject({ ok: false, code: 'pwned' });
  });
  it('čista lozinka: prihvaćena (padding unosi sa count 0 se ignorišu)', async () => {
    expect(await checkHibp(PW, { fetchImpl: range(`${other}\n${padding}`) as never })).toEqual({ ok: true });
    expect(await checkHibp(PW, { fetchImpl: range(`${sha(PW).slice(5)}:0\n${other}`) as never })).toEqual({ ok: true });
  });
  it('šalje se samo prefiks od 5 znakova, nikad lozinka ni pun heš', async () => {
    let url = '';
    let init: RequestInit | undefined;
    await checkHibp(PW, { fetchImpl: (async (u: string, i: RequestInit) => ((url = u), (init = i), new Response(other))) as never });
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${sha(PW).slice(0, 5)}`);
    expect(url).not.toContain(sha(PW).slice(5));
    expect(JSON.stringify(init)).not.toContain(PW);
  });
  it('servis nedostupan (mreža, 5xx): zatvoreno, hibp_unavailable', async () => {
    expect(await checkHibp(PW, { fetchImpl: (async () => { throw new TypeError('fetch failed'); }) as never })).toMatchObject({ ok: false, code: 'hibp_unavailable' });
    expect(await checkHibp(PW, { fetchImpl: (async () => new Response('x', { status: 503 })) as never })).toMatchObject({ ok: false, code: 'hibp_unavailable' });
  });
  it('timeout: zatvoreno, i ne čeka duže od zadatog', async () => {
    const hang = ((_u: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as never;
    const t0 = Date.now();
    expect(await checkHibp(PW, { fetchImpl: hang, timeoutMs: 50 })).toMatchObject({ ok: false, code: 'hibp_unavailable' });
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it('neispravan odgovor: zatvoreno, hibp_invalid_response', async () => {
    for (const body of ['', '<html>greška</html>', 'nije:format', `${other}\nsmeće`]) {
      expect(await checkHibp(PW, { fetchImpl: range(body) as never }), body).toMatchObject({ ok: false, code: 'hibp_invalid_response' });
    }
  });
  it('isključen režim (HIBP_ENABLED=false / hibpEnabled:false): nema poziva, lokalna pravila ostaju', async () => {
    let called = false;
    const spy = (async () => ((called = true), new Response(other))) as never;
    expect(await validatePassword(PW, { hibpEnabled: false, fetchImpl: spy })).toEqual({ ok: true });
    expect(await validatePassword('kratka', { hibpEnabled: false, fetchImpl: spy })).toMatchObject({ code: 'too_short' });
    expect(called).toBe(false);
    const prev = process.env.HIBP_ENABLED;
    process.env.HIBP_ENABLED = 'false';
    expect(await validatePassword(PW, { fetchImpl: spy })).toEqual({ ok: true });
    process.env.HIBP_ENABLED = prev;
    expect(called).toBe(false);
  });
  it('uključen režim: lokalno pravilo staje prije mreže', async () => {
    let called = false;
    const spy = (async () => ((called = true), new Response(other))) as never;
    expect(await validatePassword('kratka', { hibpEnabled: true, fetchImpl: spy })).toMatchObject({ code: 'too_short' });
    expect(called).toBe(false);
    expect(await validatePassword(PW, { hibpEnabled: true, fetchImpl: spy })).toEqual({ ok: true });
    expect(called).toBe(true);
  });
});
