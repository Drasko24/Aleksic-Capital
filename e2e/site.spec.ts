import { expect, test } from '@playwright/test';

const isMobile = (testInfo: { project: { name: string } }) => testInfo.project.name === 'mobile';

test('homepage search forwards filters to the catalog', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Prostor za vaše');
  await page.getByLabel('Lokacija').selectOption('budva');
  await page.getByRole('button', { name: 'Pretraži' }).click();
  await expect(page).toHaveURL(/\/prodaja\?grad=budva/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('u Budvi');
  await expect(page.locator('#results-count')).toContainText('3');
});

test('homepage search switches to rentals', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Izdavanje' }).check();
  await page.getByRole('button', { name: 'Pretraži' }).click();
  await expect(page).toHaveURL(/\/izdavanje$/);
  await expect(page.locator('#results-count')).toContainText('4');
});

test('location panel links to a filtered catalog', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Tivat/ }).first().click();
  await expect(page).toHaveURL(/\/prodaja\?grad=tivat/);
});

test('catalog filters, sorting and empty state use the URL', async ({ page }, testInfo) => {
  await page.goto('/prodaja');
  await expect(page.locator('#results-count')).toContainText('10');

  await page.getByLabel('Sortiranje').selectOption('price-asc');
  await expect(page).toHaveURL(/sortiranje=cijena-rastuce/);
  const prices = await page.locator('article p:last-child span:first-child').allTextContents();
  const numbers = prices.map((p) => Number(p.replace(/\D/g, '')));
  expect(numbers).toEqual([...numbers].sort((a, b) => a - b));

  // Advanced filters live in the drawer (the only filter UI on mobile).
  await page.getByRole('button', { name: isMobile(testInfo) ? /Filteri/ : /Svi filteri/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Filteri' });
  await expect(drawer).toBeVisible();
  await drawer.getByLabel('Struktura').selectOption('one-bedroom');
  await drawer.getByLabel('Lift').check();
  await drawer.getByRole('button', { name: 'Prikaži rezultate' }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/struktura=jednosoban/);
  await expect(page).toHaveURL(/pogodnosti=lift/);
  await expect(page).toHaveURL(/sortiranje=cijena-rastuce/);

  // Impossible combination → empty state with reset.
  await page.goto('/prodaja?grad=bar&cijenaDo=50000');
  await expect(page.getByRole('heading', { name: /Nema stanova/ })).toBeVisible();
  await page.getByRole('link', { name: 'Poništi filtere' }).last().click();
  await expect(page).toHaveURL(/\/prodaja$/);
});

test('detail page gallery opens, navigates by keyboard and restores focus', async ({ page }) => {
  await page.goto('/nekretnine/demo-jednosoban-stan-seljanovo-tivat');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jednosoban stan sa dizajniranim enterijerom u Seljanovu');
  await expect(page.getByText('Ovo je demonstracijski oglas.')).toBeVisible();

  const trigger = page.getByRole('button', { name: /Sve fotografije/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /Fotografije/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('1 / 7')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('2 / 7')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByText('7 / 7')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('saved properties persist and update the header counter', async ({ page }) => {
  await page.goto('/sacuvano');
  await expect(page.getByRole('heading', { name: 'Još nemate sačuvanih nekretnina' })).toBeVisible();

  await page.goto('/prodaja');
  await page.getByRole('button', { name: /Sačuvaj nekretninu: Dvosoban stan sa terasom u Bečićima/ }).click();
  // The accessible name switches to the "remove" action once saved.
  await expect(page.getByRole('button', { name: /Ukloni iz sačuvanih: Dvosoban stan sa terasom/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: 'Sačuvano (1)' }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: /Ukloni iz sačuvanih: Dvosoban stan sa terasom/ })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/sacuvano');
  await expect(page.getByRole('heading', { name: 'Dvosoban stan sa terasom u Bečićima' })).toBeVisible();
  await page.getByRole('button', { name: /Ukloni iz sačuvanih/ }).click();
  await expect(page.getByRole('heading', { name: 'Još nemate sačuvanih nekretnina' })).toBeVisible();
});

test('inquiry form validates and never fakes delivery', async ({ page }) => {
  await page.goto('/kontakt');
  await page.getByRole('button', { name: 'Pošaljite upit' }).last().click();
  await expect(page.getByText('Unesite ime i prezime.')).toBeVisible();
  await expect(page.getByLabel('Ime i prezime')).toBeFocused();

  await page.getByLabel('Ime i prezime').fill('Test Korisnik');
  await page.getByLabel('E-mail').fill('test@primjer.me');
  await page.getByLabel('Poruka').fill('Zanima me ponuda stanova u Podgorici.');
  await page.getByRole('button', { name: 'Pošaljite upit' }).last().click();
  await expect(page.getByText('Upit nije poslat')).toBeVisible();
});

test('mobile menu is an accessible dialog', async ({ page }, testInfo) => {
  test.skip(!isMobile(testInfo), 'mobile only');
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Otvori meni' });
  await open.click();
  const menu = page.getByRole('dialog', { name: 'Glavna navigacija' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await menu.getByRole('link', { name: 'O nama' }).click();
  await expect(page).toHaveURL(/\/o-nama$/);
  await expect(menu).toBeHidden();
});

test('unknown property returns 404', async ({ page }) => {
  const response = await page.goto('/nekretnine/ne-postoji');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Oglas nije pronađen' })).toBeVisible();
});

test('no horizontal overflow at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ['/', '/prodaja', '/nekretnine/demo-penthouse-rozino-budva', '/o-nama', '/kontakt', '/sacuvano']) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
