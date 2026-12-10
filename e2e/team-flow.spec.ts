// Faza 7: tim kroz UI u OBA viewporta (team-desktop, team-mobile): pozivnica (stvarni mejl iz Mailpita), prihvatanje, prijava,
// deaktivacija (sesija novog člana se gasi), aktivacija, zaboravljena lozinka (stvarni mejl), promjena lozinke, audit.
import { mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

const STORAGE = 'data/e2e-auth/owner.json';
const MAILPIT = process.env.MAILPIT_API_URL ?? 'http://127.0.0.1:8026';
const SHOTS = process.env.E2E_SHOTS_DIR ?? 'test-results/phase-7-screens';
test.use({ storageState: STORAGE });
test.describe.configure({ mode: 'serial' });

let owner: Page;
let guest: Page;
let member: Page;
let mobile = false;
let width = 1440;
let tag = '';
let email = '';
let NAME = '';
const PW1 = 'Prva-Obala-4417-planina';
const PW2 = 'Druga-Obala-6628-more';
const PW3 = 'Treca-Obala-7739-luka';
// route announcer Next-a je takođe role=alert: gleda se samo sadržaj stranice
const alertOf = (p: Page) => p.locator('#sadrzaj [role="alert"]:visible');
const press = (loc: Locator) => (mobile ? loc.tap() : loc.click());
const noOverflow = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const shot = (p: Page, name: string) => p.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });

async function mail(to: string): Promise<string> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const list = ((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json()) as { messages: { ID: string }[] }).messages ?? [];
    if (list[0]) return ((await (await fetch(`${MAILPIT}/api/v1/message/${list[0].ID}`)).json()) as { Text: string }).Text;
    if (Date.now() > deadline) throw new Error('mejl nije stigao u Mailpit');
    await new Promise((r) => setTimeout(r, 250));
  }
}
const clearMail = (to: string) => fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`, { method: 'DELETE' });
const linkIn = (text: string) => /(https?:\/\/\S+)/.exec(text)![1]!;

let nextIp = 10;
/** Svaki kontekst ima svoju (lažnu, privatnu) klijentsku adresu preko X-Forwarded-For; rate limit po IP-u ih tako razlikuje. */
async function ctx(browser: Browser, project: Record<string, unknown>, storage: boolean) {
  const ip = `10.77.${mobile ? 2 : 1}.${nextIp++}`;
  return (await browser.newContext({ ...project, storageState: storage ? STORAGE : undefined, extraHTTPHeaders: { 'x-forwarded-for': ip } })).newPage();
}

test.beforeAll(async ({ browser }, testInfo) => {
  mobile = testInfo.project.name.endsWith('mobile');
  width = mobile ? 390 : 1440;
  tag = `${mobile ? 'm' : 'd'}${Date.now().toString(36)}`;
  email = `e2e-clan-${tag}@e2e.invalid`;
  NAME = `E2E Član ${tag}`; // ime je jedinstveno po viewportu (dugmad u listi se traže po imenu)
  mkdirSync(SHOTS, { recursive: true });
  owner = await ctx(browser, testInfo.project.use, true);
  guest = await ctx(browser, testInfo.project.use, false);
  member = await ctx(browser, testInfo.project.use, false);
  await clearMail(email);
});
test.afterAll(async () => {
  await Promise.all([owner.context().close(), guest.context().close(), member.context().close()]);
});

test('vlasnik šalje pozivnicu: poruka o slanju, stavka na čekanju, duplikat se odbija', async () => {
  await owner.goto('/admin/tim');
  await expect(owner.getByRole('heading', { level: 1, name: 'Tim' })).toBeVisible();
  const invite = owner.getByRole('form', { name: 'Nova pozivnica' });
  await invite.getByLabel('Email').fill(email);
  await press(invite.getByRole('button', { name: 'Pošalji pozivnicu' }));
  await expect(owner.getByRole('status').filter({ hasText: 'Pozivnica je poslata.' })).toBeVisible();
  await expect(owner.getByText(email)).toBeVisible();
  await invite.getByLabel('Email').fill(email);
  await press(invite.getByRole('button', { name: 'Pošalji pozivnicu' }));
  await expect(owner.getByRole('status').filter({ hasText: 'Pozivnica za tu adresu već postoji' })).toBeVisible();
  await noOverflow(owner);
  await shot(owner, 'tim');
});

test('prihvatanje: token iz fragmenta se uklanja iz adrese, pogrešan email odbijen, ispravan pravi nalog', async () => {
  const link = linkIn(await mail(email));
  expect(new URL(link).hash).toMatch(/^#t=[A-Za-z0-9_-]{43}$/);
  await guest.goto(link);
  await expect(guest.getByRole('heading', { level: 1, name: 'Pozivnica' })).toBeVisible();
  await expect(guest.getByLabel('Email na koji je stigla pozivnica')).toBeVisible();
  expect(new URL(guest.url()).hash, 'token se uklanja iz adresne trake').toBe('');
  await noOverflow(guest);
  await shot(guest, 'pozivnica');

  await guest.getByLabel('Email na koji je stigla pozivnica').fill('neko-drugi@e2e.invalid');
  await guest.getByLabel('Ime i prezime').fill(NAME);
  await guest.getByLabel('Nova lozinka').fill(PW1);
  await guest.getByLabel('Ponovite lozinku').fill(PW1);
  await press(guest.getByRole('button', { name: 'Napravi nalog' }));
  await expect(alertOf(guest)).toContainText('Pozivnica nije važeća');

  await guest.getByLabel('Email na koji je stigla pozivnica').fill(email);
  await guest.getByLabel('Ponovite lozinku').fill('nije-ista-lozinka');
  await press(guest.getByRole('button', { name: 'Napravi nalog' }));
  await expect(alertOf(guest)).toContainText('Lozinke se ne poklapaju');
  await guest.getByLabel('Ponovite lozinku').fill(PW1);
  await press(guest.getByRole('button', { name: 'Napravi nalog' }));
  await expect(guest.getByRole('status')).toContainText('Nalog je napravljen');

  // link je jednokratan: ponovno otvaranje ne radi
  await guest.goto('/'); // novo učitavanje stranice, kao klik na link iz mejla (isti URL sa fragmentom ne bi ponovo učitao stranicu)
  await guest.goto(link);
  await guest.getByLabel('Email na koji je stigla pozivnica').fill(email);
  await guest.getByLabel('Ime i prezime').fill(NAME);
  await guest.getByLabel('Nova lozinka').fill(PW2);
  await guest.getByLabel('Ponovite lozinku').fill(PW2);
  await press(guest.getByRole('button', { name: 'Napravi nalog' }));
  await expect(alertOf(guest)).toContainText('već iskorišćena');
});

test('novi član: prijava kao administrator, nema Tim/Audit, /admin/tim je 404; promjena lozinke u nalogu', async () => {
  await member.goto('/adminSs');
  await member.getByLabel('Email').fill(email);
  await member.getByLabel('Lozinka').fill(PW1);
  await press(member.getByRole('button', { name: 'Prijavi se' }));
  await expect(member).toHaveURL(/\/admin$/);
  await expect(member.getByRole('link', { name: 'Tim', exact: true })).toHaveCount(0);
  await expect(member.getByRole('link', { name: 'Audit', exact: true })).toHaveCount(0);
  expect((await member.goto('/admin/tim'))!.status()).toBe(404);

  await member.goto('/admin/nalog');
  await expect(member.getByRole('heading', { level: 1, name: 'Nalog' })).toBeVisible();
  await member.getByLabel('Trenutna lozinka').fill('pogresna-lozinka-1');
  await member.getByLabel('Nova lozinka', { exact: true }).fill(PW2);
  await member.getByLabel('Ponovite lozinku').fill(PW2);
  await press(member.getByRole('button', { name: 'Promijeni lozinku' }));
  await expect(alertOf(member)).toContainText('Trenutna lozinka nije ispravna');
  await member.getByLabel('Trenutna lozinka').fill(PW1);
  await press(member.getByRole('button', { name: 'Promijeni lozinku' }));
  await expect(member.getByRole('status')).toContainText('Lozinka je promijenjena');
  await noOverflow(member);
  await shot(member, 'nalog');
  await member.goto('/admin'); // nova sesija iz odgovora važi
  await expect(member.getByRole('heading', { level: 1, name: 'Oglasi' })).toBeVisible();
});

test('deaktivacija gasi sesiju novog člana i blokira prijavu; aktivacija vraća pristup', async () => {
  await owner.goto('/admin/tim');
  await expect(owner.getByText(email)).toBeVisible();
  const deact = owner.getByRole('button', { name: `Deaktiviraj nalog: ${NAME}` });
  if (!mobile) {
    // desktop: „Deaktiviraj“ je u istoj liniji kao „Sačuvaj ulogu“ i ne prelama tekst
    const row = owner.locator('li', { hasText: email });
    const [b1, b2] = [await deact.boundingBox(), await row.getByRole('button', { name: 'Sačuvaj ulogu' }).boundingBox()];
    expect(Math.abs((b1!.y + b1!.height / 2) - (b2!.y + b2!.height / 2))).toBeLessThan(8);
    expect(b1!.height).toBeLessThan(48);
    await shot(owner, 'tim-clan-red');
  }
  await press(deact);
  await expect(owner.getByRole('status').filter({ hasText: 'Nalog je deaktiviran' })).toBeVisible();
  await member.goto('/admin');
  await expect(member).toHaveURL(/\/adminSs/);
  await member.getByLabel('Email').fill(email);
  await member.getByLabel('Lozinka').fill(PW2);
  await press(member.getByRole('button', { name: 'Prijavi se' }));
  await expect(alertOf(member)).toBeVisible();
  await owner.goto('/admin/tim');
  await press(owner.getByRole('button', { name: `Aktiviraj nalog: ${NAME}` }));
  await expect(owner.getByRole('status').filter({ hasText: 'ponovo aktivan' })).toBeVisible();
});

test('zaboravljena lozinka: isti odgovor za nepostojeći nalog, mejl, reset, stari link ne radi, prijava novom lozinkom', async () => {
  await clearMail(email);
  const msg = 'Ako nalog postoji, poslali smo link';
  await guest.goto('/adminSs');
  await press(guest.getByRole('link', { name: 'Zaboravili ste lozinku?' }));
  await expect(guest).toHaveURL(/\/zaboravljena-lozinka$/);
  await guest.getByLabel('Email').fill(`nepostoji-${tag}@e2e.invalid`);
  await press(guest.getByRole('button', { name: 'Pošalji link' }));
  await expect(guest.getByRole('status')).toContainText(msg);
  await guest.getByLabel('Email').fill(email);
  await press(guest.getByRole('button', { name: 'Pošalji link' }));
  await expect(guest.getByRole('status')).toContainText(msg);
  await noOverflow(guest);
  await shot(guest, 'zaboravljena-lozinka');

  const link = linkIn(await mail(email));
  expect(link).toMatch(/\/reset-lozinke#t=[A-Za-z0-9_-]{43}$/);
  await guest.goto(link);
  await expect(guest.getByRole('heading', { level: 1, name: 'Nova lozinka' })).toBeVisible();
  await expect(guest.getByLabel('Nova lozinka')).toBeVisible();
  expect(new URL(guest.url()).hash).toBe('');
  await shot(guest, 'reset-lozinke');
  await guest.getByLabel('Nova lozinka').fill(PW3);
  await guest.getByLabel('Ponovite lozinku').fill(PW3);
  await press(guest.getByRole('button', { name: 'Postavi lozinku' }));
  await expect(guest.getByRole('status')).toContainText('Lozinka je promijenjena');

  await guest.goto('/');
  await guest.goto(link); // iskorišćen link
  await guest.getByLabel('Nova lozinka').fill(PW2);
  await guest.getByLabel('Ponovite lozinku').fill(PW2);
  await press(guest.getByRole('button', { name: 'Postavi lozinku' }));
  await expect(alertOf(guest)).toContainText('nije važeći');

  await member.goto('/adminSs');
  await member.getByLabel('Email').fill(email);
  await member.getByLabel('Lozinka').fill(PW2);
  await press(member.getByRole('button', { name: 'Prijavi se' }));
  await expect(alertOf(member)).toBeVisible();
  await member.getByLabel('Lozinka').fill(PW3);
  await press(member.getByRole('button', { name: 'Prijavi se' }));
  await expect(member).toHaveURL(/\/admin$/);
});

test('audit (vlasnik): događaji tima bez emailova i tokena; tabela se pomjera, nema horizontalnog preliva stranice', async () => {
  await owner.goto('/admin/audit');
  await expect(owner.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible();
  const table = owner.getByRole('region', { name: 'Audit događaji' });
  for (const label of ['Pozivnica kreirana', 'Pozivnica prihvaćena', 'Nalog deaktiviran', 'Reset lozinke']) await expect(table).toContainText(label);
  const text = (await table.innerText()) + (await owner.locator('main').innerText());
  expect(text).not.toContain('@');
  expect(text).not.toMatch(/[A-Za-z0-9_-]{43}/);
  await noOverflow(owner);
  await shot(owner, 'audit');
});
