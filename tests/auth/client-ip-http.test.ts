// Faza 4/§15.D: izvođenje IP adrese kroz stvaran server: forwarded zaglavlja iz nepouzdanog izvora, TRUSTED_PROXIES,
// ubacivanje x-ac-client-ip izvana, Retry-After. IP se posmatra kroz ključeve rate_limit tabele.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from '../helpers/next-server';
import { cleanTestData, connect } from '../helpers/auth-env';

const env = connect();
let open: TestServer; // bez TRUSTED_PROXIES
let behind: TestServer; // iza proxyja koji dodaje 10.0.0.0/8

beforeAll(async () => {
  await cleanTestData(env);
  open = await startServer(3331, { TRUSTED_PROXIES: undefined });
  behind = await startServer(3332, { TRUSTED_PROXIES: '10.0.0.0/8' });
}, 180_000);
afterAll(async () => {
  await open?.stop();
  await behind?.stop();
  await cleanTestData(env);
  await env.app.end();
  await env.owner.end();
});

let n = 0;
const wrongLogin = (s: TestServer, headers: Record<string, string>) =>
  fetch(`${s.base}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: s.base, ...headers },
    body: JSON.stringify({ email: `ip${++n}-${Date.now()}@p4test.invalid`, password: 'pogresna-lozinka-1' }),
  });
const pathKeys = async () => (await env.owner`SELECT key FROM rate_limit WHERE key LIKE '%|/sign-in/email'`).map((r) => r.key as string);

describe('bez TRUSTED_PROXIES', () => {
  it('forwarded zaglavlja se ignorišu: promjena X-Forwarded-For ne zaobilazi limit po putanji (jedan bucket)', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await wrongLogin(open, { 'x-forwarded-for': `6.6.6.${i}`, 'x-real-ip': `7.7.7.${i}`, 'x-ac-client-ip': `8.8.8.${i}` })).status);
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses.slice(5)).toEqual([429, 429]);
    const keys = await pathKeys();
    expect(keys).toEqual(['no-trusted-ip|/sign-in/email']);
  });
  it('429 nosi standardni Retry-After', async () => {
    const res = await wrongLogin(open, { 'x-forwarded-for': '6.6.6.99' });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('sa TRUSTED_PROXIES=10.0.0.0/8', () => {
  it('klijent je prvi nepouzdani s desna; falsifikovani lijevi unosi se ne koriste', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    await wrongLogin(behind, { 'x-forwarded-for': '6.6.6.6, 203.0.113.9, 10.1.1.1' });
    expect(await pathKeys()).toEqual(['203.0.113.9|/sign-in/email']);
  });
  it('x-ac-client-ip poslan izvana se prepisuje: ne može nametnuti adresu', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    await wrongLogin(behind, { 'x-forwarded-for': '203.0.113.50', 'x-ac-client-ip': '1.2.3.4' });
    await wrongLogin(behind, { 'x-ac-client-ip': '1.2.3.4' }); // bez XFF Next sam upisuje peer adresu (127.0.0.1)
    const keys = (await pathKeys()).sort();
    expect(keys).toEqual(['127.0.0.1|/sign-in/email', '203.0.113.50|/sign-in/email']); // nikad 1.2.3.4
  });
  it('neispravan lanac ne dobija ime po izboru napadača (zajednički bucket)', async () => {
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    await wrongLogin(behind, { 'x-forwarded-for': 'nije-ip, 203.0.113.9' }); // desni je valjan: koristi se
    await wrongLogin(behind, { 'x-forwarded-for': '203.0.113.9, nije-ip' }); // desni neispravan: odbaci sve
    expect((await pathKeys()).sort()).toEqual(['203.0.113.9|/sign-in/email', 'no-trusted-ip|/sign-in/email']);
  });
  it('OGRANIČENJE (dokumentovano): ko stigne do aplikacije mimo proxyja može sam poslati X-Forwarded-For', async () => {
    // Next ne dodaje peer adresu u zaglavlje (upisuje je samo ako zaglavlja nema), pa aplikacija ne može razlikovati
    // proxy od napadača. Zato aplikacija mora biti mrežno dostupna samo preko proxyja; ovdje se ponašanje samo bilježi.
    await env.owner`DELETE FROM rate_limit WHERE key LIKE '%|/sign-in/email'`;
    await wrongLogin(behind, { 'x-forwarded-for': '6.6.6.6' });
    expect(await pathKeys()).toEqual(['6.6.6.6|/sign-in/email']);
  });
});
