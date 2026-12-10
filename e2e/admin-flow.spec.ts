// Faza 6: osnovni admin tok u OBA viewporta (projekti desktop-flow i mobile-flow, touch): novi nacrt → izmjena → fotografije (upload sa progresom,
// greške, redosljed, naslovna, brisanje) → objava (otključana tek sa fotografijom) → arhiviranje. Prijava je u auth.setup.ts
// (na mobilnom viewportu). Fotografije su pravi originali klijenta (docs/assets/raw) smanjeni na 1600 px.
import { mkdirSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import sharp from 'sharp';

const STORAGE = 'data/e2e-auth/owner.json'; // isti put kao u auth.setup.ts

test.use({ storageState: STORAGE });
test.describe.configure({ mode: 'serial' });

// Snimci idu u ignorisani test-results; za dokumentaciju: E2E_SHOTS_DIR=docs/plans/raw/phase-6-screens
const SHOTS = process.env.E2E_SHOTS_DIR ?? 'test-results/phase-6-screens';
let page: Page;
let mobile = false;
const photo = (src: string, position = 'centre') => sharp(src).resize(1600, 1067, { fit: 'cover', position }).jpeg({ quality: 85 }).toBuffer();
const L = (label: string) => page.locator('main').getByLabel(label, { exact: true });
const press = (loc: Locator) => (mobile ? loc.tap() : loc.click());
const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.beforeAll(async ({ browser }, testInfo) => {
  mobile = testInfo.project.name.startsWith('mobile');
  mkdirSync(SHOTS, { recursive: true });
  const ctx = await browser.newContext({ ...testInfo.project.use, storageState: STORAGE });
  page = await ctx.newPage();
});
test.afterAll(async () => page.context().close());

test('novi nacrt: popuna, čuvanje i izmjena naslova; objava zaključana bez fotografije', async ({}, testInfo) => {
  const title = `E2E tok ${testInfo.project.name}`;
  await page.goto('/admin');
  await press(page.getByRole('link', { name: 'Novi oglas', exact: true }).first());
  await expect(page.getByRole('heading', { level: 1, name: 'Novi oglas' })).toBeVisible();
  await L('Naslov').fill(title);
  await L('Sažetak').fill('Probni sažetak oglasa za e2e tok.');
  await L('Vrsta ponude').selectOption('sale');
  await L('Tip nekretnine').selectOption('apartment');
  await L('Struktura').selectOption('two-bedroom');
  await L('Grad').selectOption('budva');
  await L('Površina (m²)').fill('61');
  await L('Cijena (€)').fill('180000');
  await press(page.getByRole('button', { name: 'Sačuvaj nacrt' }));
  await expect(page).toHaveURL(/\/admin\/nekretnine\/[0-9a-f-]{36}\?novo=1/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByRole('button', { name: 'Objavi', exact: true })).toBeDisabled();
  await expect(page.locator('#objava-uslovi')).toContainText('fotografij');

  await L('Naslov').fill(`${title}, izmijenjen`);
  await press(page.getByRole('button', { name: 'Sačuvaj izmjene' }));
  await expect(page.getByRole('status').filter({ hasText: 'Izmjene su sačuvane.' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${title}, izmijenjen`);
});

test('greške uploada: HEIC i prevelik fajl odbijeni prije slanja, neispravan sadržaj odbijen na serveru, bez dugmeta Ponovi', async () => {
  const input = page.getByTestId('photo-input');
  await input.setInputFiles([
    { name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.from('x') },
    { name: 'velika.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(15 * 1024 * 1024 + 1, 1) },
    { name: 'laz.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('ovo nije fotografija') },
  ]);
  const list = page.getByRole('list', { name: 'Slanje fotografija' });
  await expect(list).toContainText('HEIC format nije podržan');
  await expect(list).toContainText('veća od 15 MB');
  await expect(list).toContainText('Fajl nije valjana fotografija');
  await expect(list.getByRole('button', { name: 'Ponovi' })).toHaveCount(0);
  const dismiss = list.getByRole('button', { name: 'Ukloni iz spiska' });
  while ((await dismiss.count()) > 0) await press(dismiss.first());
  await expect(list).toHaveCount(0);
  await expect(page.getByTestId('photo-card')).toHaveCount(0);
});

test('upload dvije fotografije: progres po fajlu, kartice, objava se otključava', async () => {
  const [a, b] = await Promise.all([photo('docs/assets/raw/horizontal1.jpg'), photo('docs/assets/raw/horizontal3.jpeg', 'left')]);
  await page.getByTestId('photo-input').setInputFiles([
    { name: 'prva.jpg', mimeType: 'image/jpeg', buffer: a },
    { name: 'druga.jpg', mimeType: 'image/jpeg', buffer: b },
  ]);
  const list = page.getByRole('list', { name: 'Slanje fotografija' });
  await expect(list.locator('progress')).toHaveCount(2);
  await expect(list.locator('li[data-status="done"]')).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByTestId('photo-card')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: /Fotografije \(2 od 40\)/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Objavi', exact: true })).toBeEnabled();
  await noOverflow();
  await page.locator('#fotografije').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/fotografije-${mobile ? 390 : 1440}.png`, fullPage: true });
});

test('redosljed i naslovna (touch i miš): Gore/Dolje i „Naslovna“; ciljevi dodira ≥ 44 px na telefonu', async () => {
  const cards = page.getByTestId('photo-card');
  const srcs = async () => Promise.all((await cards.all()).map((c) => c.locator('img').getAttribute('src')));
  const [s1, s2] = await srcs();
  if (mobile) {
    for (const b of await cards.first().getByRole('button').all()) {
      const box = await b.boundingBox();
      expect(box!.height, 'visina dugmeta').toBeGreaterThanOrEqual(44);
      expect(box!.width, 'širina dugmeta').toBeGreaterThanOrEqual(44);
    }
  }
  await press(page.getByRole('button', { name: 'Postavi fotografiju 2 za naslovnu' }));
  await expect.poll(async () => (await srcs())[0]).toBe(s2);
  await expect(cards.first()).toContainText('Naslovna');
  await press(page.getByRole('button', { name: 'Pomjeri fotografiju 1 dolje' }));
  await expect.poll(async () => (await srcs())[0]).toBe(s1);
  await expect(page.getByRole('button', { name: 'Pomjeri fotografiju 1 gore' })).toBeDisabled();
});

test('objava, zabrana brisanja posljednje fotografije, arhiviranje', async () => {
  await press(page.getByRole('button', { name: 'Objavi', exact: true }));
  await expect(page.getByRole('button', { name: 'Arhiviraj' })).toBeVisible();

  // brisanje jedne uz potvrdu u dijalogu (Odustani ne briše)
  await press(page.getByRole('button', { name: 'Obriši fotografiju 2' }));
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await press(dialog.getByRole('button', { name: 'Odustani' }));
  await expect(page.getByTestId('photo-card')).toHaveCount(2);
  await press(page.getByRole('button', { name: 'Obriši fotografiju 2' }));
  await press(dialog.getByRole('button', { name: 'Obriši', exact: true }));
  await expect(page.getByTestId('photo-card')).toHaveCount(1);

  // posljednja fotografija objavljenog oglasa: dugme je onemogućeno i objašnjeno
  await expect(page.getByRole('button', { name: 'Obriši fotografiju 1' })).toBeDisabled();
  await expect(page.locator('#fotografije')).toContainText('mora imati najmanje jednu fotografiju');
  await noOverflow();

  await press(page.getByRole('button', { name: 'Arhiviraj' }));
  await expect(page.getByRole('button', { name: 'Arhiviraj' })).toHaveCount(0);
  await page.goto('/admin?status=archived&q=E2E+tok');
  await expect(page.getByText(/E2E tok/).first()).toBeVisible();
});

test('320 px: uređivanje sa fotografijama je upotrebljivo bez horizontalnog skrola', async () => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/admin?q=E2E+tok');
  await press(page.getByRole('link', { name: /Uredi: E2E tok/ }).first());
  await expect(page.getByTestId('photo-card').first()).toBeVisible();
  await noOverflow();
});

test('novi oglas u jednom toku: podaci, fotografije, objava odmah i pregled na istoj stranici', async ({}, testInfo) => {
  const title = `E2E jedan tok ${testInfo.project.name}`;
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto('/admin/nekretnine/nova');
  await expect(page.locator('#fotografije')).toBeVisible();
  await L('Naslov').fill(title);
  await L('Sažetak').fill('Probni sažetak oglasa za jedan tok.');
  await L('Vrsta ponude').selectOption('sale');
  await L('Tip nekretnine').selectOption('apartment');
  await L('Struktura').selectOption('two-bedroom');
  await L('Grad').selectOption('budva');
  await L('Površina (m²)').fill('58');
  await L('Cijena (€)').fill('150000');

  // bez fotografije objava odmah nije moguća
  await expect(page.getByLabel('Objavi oglas odmah')).toBeDisabled();
  await page.getByTestId('photo-input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await photo('docs/assets/raw/horizontal1.jpg') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await photo('docs/assets/raw/horizontal2.jpg', 'left') },
  ]);
  await expect(page.getByTestId('photo-card')).toHaveCount(2);
  await noOverflow();
  await page.screenshot({ path: `${SHOTS}/jedan-tok-${mobile ? 390 : 1440}.png`, fullPage: true });

  await press(page.getByRole('button', { name: 'Pomjeri fotografiju 2 gore' }));
  await page.getByLabel('Objavi oglas odmah').check();
  await press(page.getByRole('button', { name: 'Sačuvaj i objavi' }));
  await expect(page).toHaveURL(/\/admin\/nekretnine\/[0-9a-f-]{36}\?novo=1/, { timeout: 60_000 });
  await expect(page.getByTestId('photo-card')).toHaveCount(2);
  await expect(page.locator('#status').getByText('Objavljeno', { exact: true })).toBeVisible();

  // pregled prikazuje otpremljene fotografije (galerija), ne samo njihov broj
  await page.goto(`${page.url().split('?')[0]}/pregled`);
  await expect(page.locator('article img').first()).toBeVisible();
  expect(await page.locator('article img').evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).length)).toBeGreaterThan(0);

  // pregled iz istog toka
  await page.goto('/admin/nekretnine/nova');
  await L('Naslov').fill(`${title} pregled`);
  await L('Sažetak').fill('Probni sažetak za pregled.');
  await L('Vrsta ponude').selectOption('rent');
  await L('Tip nekretnine').selectOption('apartment');
  await L('Struktura').selectOption('studio');
  await L('Grad').selectOption('budva');
  await L('Površina (m²)').fill('30');
  await press(page.getByRole('button', { name: 'Sačuvaj i otvori pregled' }));
  await expect(page).toHaveURL(/\/admin\/nekretnine\/[0-9a-f-]{36}\/pregled/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${title} pregled`);
});

test('nova nekretnina: neispravan unos prebacuje fokus i scroll na prvo obavezno polje', async () => {
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto('/admin/nekretnine/nova');
  await L('Naslov').fill('E2E fokus greške');
  await page.getByRole('button', { name: 'Sačuvaj nacrt' }).scrollIntoViewIfNeeded();
  await press(page.getByRole('button', { name: 'Sačuvaj nacrt' }));
  const firstInvalid = page.locator('[aria-invalid="true"]').first();
  await expect(firstInvalid).toBeVisible();
  await expect(firstInvalid).toBeFocused();
  await expect(firstInvalid).toBeInViewport();
});
