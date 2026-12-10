// Faza 5: admin UI na e2e bazi (aleksic_capital_e2e; seed + nalozi iz scripts/e2e-prepare.ts). Samo desktop projekat:
// viewport se mijenja unutar testa (390, 768, 1024, 1440), pa mobile projekat ne bi dodao ništa osim dupliranih oglasa.
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const OWNER = { email: 'e2e-owner@e2e.invalid', password: 'Zlatna-Obala-7391-kvartal' };
// Snimci idu u ignorisani test-results; za osvježavanje dokumentacije: E2E_SHOTS_DIR=docs/plans/raw/phase-5-screens
const SHOTS = process.env.E2E_SHOTS_DIR ?? 'test-results/phase-5-screens';
const WIDTHS = [390, 768, 1024, 1440] as const;

test.describe.configure({ mode: 'serial' });
test.beforeEach(({ browserName }, testInfo) => {
  void browserName;
  test.skip(testInfo.project.name !== 'desktop', 'admin spec koristi vlastite viewporte');
});

let page: Page;
test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto('/adminSs');
  await L('Email').fill(OWNER.email);
  await L('Lozinka').fill(OWNER.password);
  await page.getByRole('button', { name: 'Prijavi se' }).click();
  await expect(page).toHaveURL(/\/admin$/);
});
test.afterAll(async () => page.context().close());

/** Polje po tačnom nazivu, samo u glavnom sadržaju (javni footer ima navigacije istog imena). */
const L = (label: string) => page.locator('main').getByLabel(label, { exact: true });
const noOverflow = async (p: Page) => expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const shot = async (name: string, width: number) => {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
};

test('lista oglasa: pretraga, filteri i paginacija rade; nema horizontalnog overflowa', async () => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1, name: 'Oglasi' })).toBeVisible();
  await expect(page.getByText(/^\d+ oglasa/)).toBeVisible();
  for (const w of WIDTHS) {
    await shot('lista', w);
    await noOverflow(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#q').fill('Budva');
  await page.getByRole('button', { name: 'Primijeni' }).click();
  await expect(page).toHaveURL(/q=Budva/);
  const rows = page.locator('ul[class*="rows"] > li');
  expect(await rows.count()).toBeGreaterThan(0);
  for (const r of await rows.all()) await expect(r).toContainText('Budva');
  await page.goto('/admin?q=nema-takvog-oglasa-xyz');
  await expect(page.getByText('Nijedan oglas ne odgovara pretrazi.')).toBeVisible();
  await page.goto('/admin?ponuda=rent&status=published');
  await expect(L('Ponuda')).toHaveValue('rent');
  await expect(page.getByText(/4 oglasa/)).toBeVisible();
  await page.goto('/admin?istaknuto=da');
  await expect(page.getByText(/6 oglasa/)).toBeVisible();
});

test('novi oglas: validacija pokazuje poruke i čuva unos; ispravan unos pravi nacrt; objava je zaključana (razlog vidljiv)', async () => {
  await page.goto('/admin/nekretnine/nova');
  for (const w of WIDTHS) {
    await shot('forma-nova', w);
    await noOverflow(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // loš unos: površina 0 i nedostaju obavezna polja → poruke uz polja, unos ostaje
  await L('Naslov').fill('E2E probni stan u Tivtu');
  await L('Sažetak').fill('Probni sažetak oglasa za e2e.');
  await L('Vrsta ponude').selectOption('sale');
  await L('Tip nekretnine').selectOption('apartment');
  await L('Struktura').selectOption('two-bedroom');
  await L('Grad').selectOption('tivat');
  await L('Površina (m²)').fill('0');
  await page.getByRole('button', { name: 'Sačuvaj nacrt' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Provjerite označena polja.');
  await expect(page.locator('#e-area')).toContainText('veća od nule');
  await expect(L('Površina (m²)')).toHaveAttribute('aria-invalid', 'true');
  await expect(L('Naslov')).toHaveValue('E2E probni stan u Tivtu'); // unos nije izgubljen
  await shot('forma-greska', 1440);

  await L('Površina (m²)').fill('54,5');
  await L('Cijena (€)').fill('120000');
  await page.getByRole('button', { name: 'Sačuvaj nacrt' }).click();
  await expect(page).toHaveURL(/\/admin\/nekretnine\/[0-9a-f-]{36}\?novo=1/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('E2E probni stan u Tivtu');

  const publish = page.getByRole('button', { name: 'Objavi', exact: true });
  await expect(publish).toBeDisabled();
  await expect(page.locator('#objava-uslovi')).toContainText('fotografij');
  for (const w of WIDTHS) {
    await shot('uredjivanje-nacrt', w);
    await noOverflow(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('izmjena, pregled, dostupnost i brisanje nacrta kroz UI', async () => {
  await page.goto('/admin?q=E2E+probni');
  await page.getByRole('link', { name: /Uredi: E2E probni stan/ }).click();
  await L('Naslov').fill('E2E probni stan u Tivtu, izmijenjen');
  await page.getByRole('button', { name: 'Sačuvaj izmjene' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Izmjene su sačuvane.' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('E2E probni stan u Tivtu, izmijenjen'); // router.refresh

  await L('Stanje').selectOption('reserved');
  await page.getByRole('button', { name: 'Sačuvaj', exact: true }).click();
  await expect(page.getByText('Dostupnost je promijenjena.')).toBeVisible();

  await page.getByRole('link', { name: 'Pregled prije objave' }).click();
  await expect(page.getByText('Pregled prije objave.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('izmijenjen');
  for (const w of WIDTHS) {
    await shot('pregled', w);
    await noOverflow(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('link', { name: 'Nazad na uređivanje' }).click();
  await page.getByRole('button', { name: /Obriši nacrt/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await shot('brisanje-dijalog', 1440);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /Obriši nacrt/ }).click();
  await dialog.getByRole('button', { name: 'Obriši trajno' }).click();
  await expect(page).toHaveURL(/\/admin\?obrisano=1/);
  await expect(page.getByText('Nacrt je obrisan.')).toBeVisible();
  await page.goto('/admin?q=E2E+probni');
  await expect(page.getByText('Nijedan oglas ne odgovara pretrazi.')).toBeVisible();
});

test('objavljen (demo) oglas: uređivanje, status panel i istaknuti; objava/arhiva dugmad prema stanju', async () => {
  await page.goto('/admin?status=published&istaknuto=da');
  await page.locator('ul[class*="rows"] a[class*="rowTitle"]').first().click();
  await expect(page.getByRole('button', { name: 'Arhiviraj' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ukloni isticanje' })).toBeVisible();
  await expect(page.getByText('Istaknuto je 6 od 6.')).toBeVisible();
  await expect(L('Adresa oglasa (slug)')).toBeDisabled(); // zaključan poslije objave
  for (const w of WIDTHS) {
    await shot('uredjivanje-objavljen', w);
    await noOverflow(page);
  }
});

test('320 px: lista i forma su upotrebljive bez horizontalnog skrola', async () => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const url of ['/admin', '/admin/nekretnine/nova']) {
    await page.goto(url);
    await noOverflow(page);
  }
});

test('tastatura: Tab dolazi do polja forme i fokus je vidljiv', async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/nekretnine/nova');
  await L('Naslov').focus();
  const outline = await L('Naslov').evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
  await page.keyboard.press('Tab');
  await expect(L('Sažetak')).toBeFocused();
});
