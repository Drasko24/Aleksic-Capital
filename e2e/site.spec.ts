import { expect, test } from '@playwright/test';

const isMobile = (testInfo: { project: { name: string } }) => testInfo.project.name === 'mobile';

test('homepage hero shows the approved copy', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('section[aria-labelledby="hero-title"]');
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Aleksić Capital');
  await expect(hero).toContainText('Real Estate Montenegro');
  await expect(hero).toContainText('Nekretnine koje imaju vrijednost. Vaša vizija. Naš prostor.');
});

test('homepage search: "Sve" default, live count, dependent neighbourhoods', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('search', { name: 'Pretraga nekretnina' });
  const submit = search.getByRole('button', { name: /Pretraži/ });
  await expect(search.getByRole('radio', { name: 'Sve' })).toBeChecked();
  await expect(submit).toContainText('(14)');
  await expect(search.getByLabel('Naselje')).toBeDisabled();

  await search.getByLabel('Grad').selectOption('podgorica');
  await expect(submit).toContainText('(5)');
  await search.getByLabel('Naselje').selectOption('Zabjelo');
  await expect(submit).toContainText('(1)');
  await submit.click();
  await expect(page).toHaveURL(/\/nekretnine\?grad=podgorica&naselje=Zabjelo$/);
  await expect(page.locator('#results-count')).toContainText('1');
});

test('homepage search forwards sale filters to the catalog', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('search', { name: 'Pretraga nekretnina' });
  await search.getByRole('radio', { name: 'Prodaja' }).check();
  await search.getByLabel('Grad').selectOption('budva');
  await search.getByRole('button', { name: /Pretraži/ }).click();
  await expect(page).toHaveURL(/\/prodaja\?grad=budva/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('u Budvi');
  await expect(page.locator('#results-count')).toContainText('3');
});

test('homepage search never mixes rental and sale prices', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('search', { name: 'Pretraga nekretnina' });
  // With "Sve", a monthly price option switches the selector to rentals.
  await search.getByLabel('Cijena do').selectOption('rent:700');
  await expect(search.getByRole('radio', { name: 'Izdavanje' })).toBeChecked();
  await search.getByRole('button', { name: /Pretraži/ }).click();
  await expect(page).toHaveURL(/\/izdavanje\?cijenaDo=700$/);
  await expect(page.locator('#results-count')).toContainText('3');
});

test('location panel links to a filtered catalog', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Tivat/ }).first().click();
  await expect(page).toHaveURL(/\/prodaja\?grad=tivat/);
});

test('all-properties catalog: offer type, additional filters and filter tags', async ({ page }, testInfo) => {
  await page.goto('/nekretnine');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sve nekretnine');
  await expect(page.locator('#results-count')).toContainText('14');
  await page.getByRole('navigation', { name: 'Vrsta ponude' }).getByRole('link', { name: /Izdavanje/ }).click();
  await expect(page).toHaveURL(/\/izdavanje$/);
  await expect(page.locator('#results-count')).toContainText('4');

  if (!isMobile(testInfo)) {
    await page.goto('/nekretnine?grad=budva');
    await page.getByRole('button', { name: 'Više filtera' }).click();
    await page.getByRole('group', { name: 'Dodatni filteri' }).getByLabel('Kupatila').selectOption('2');
    await expect(page).toHaveURL(/kupatila=2/);
    await expect(page.locator('#results-count')).toContainText('1');
    await page.getByRole('button', { name: /Kupatila: 2\+/ }).click();
    await expect(page).not.toHaveURL(/kupatila/);
    await expect(page).toHaveURL(/grad=budva/);
  }
});

test('catalog filters, sorting and empty state use the URL', async ({ page }, testInfo) => {
  await page.goto('/prodaja');
  await expect(page.locator('#results-count')).toContainText('10');

  await page.getByLabel('Sortiranje').selectOption('price-asc');
  await expect(page).toHaveURL(/sortiranje=cijena-rastuce/);
  const prices = await page.locator('article [class*="amount"]').allTextContents();
  const numbers = prices.map((p) => Number(p.replace(/\D/g, '')));
  expect(numbers.length).toBeGreaterThan(1);
  expect(numbers).toEqual([...numbers].sort((a, b) => a - b));

  if (isMobile(testInfo)) {
    // On mobile every filter lives in the sheet; the apply button shows the live count.
    await page.getByRole('button', { name: /^Filteri/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Filteri' });
    await expect(drawer).toBeVisible();
    await drawer.getByLabel('Broj soba').selectOption('one-bedroom');
    await drawer.getByLabel('Lift').check();
    await drawer.getByRole('button', { name: /Prikaži \d+ rezultat/ }).click();
    await expect(drawer).toBeHidden();
  } else {
    // On desktop additional filters expand inline and apply immediately.
    await page.getByRole('button', { name: 'Više filtera' }).click();
    const more = page.getByRole('group', { name: 'Dodatni filteri' });
    await more.getByLabel('Broj soba').selectOption('one-bedroom');
    await expect(page).toHaveURL(/struktura=jednosoban/);
    // Applies immediately: the checked state follows the URL after the navigation.
    await more.getByLabel('Lift').click();
    await expect(more.getByLabel('Lift')).toBeChecked();
  }
  await expect(page).toHaveURL(/struktura=jednosoban/);
  await expect(page).toHaveURL(/pogodnosti=lift/);
  await expect(page).toHaveURL(/sortiranje=cijena-rastuce/);

  // Impossible combination → empty state with reset.
  await page.goto('/prodaja?grad=bar&cijenaDo=50000');
  await expect(page.getByRole('heading', { name: /Nema nekretnina/ })).toBeVisible();
  await page.getByRole('link', { name: 'Poništi filtere' }).last().click();
  await expect(page).toHaveURL(/\/prodaja$/);
});

test('detail page gallery opens, navigates by keyboard and restores focus', async ({ page }) => {
  await page.goto('/nekretnine/demo-jednosoban-stan-seljanovo-tivat');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jednosoban stan sa dizajniranim enterijerom u Seljanovu');
  await expect(page.getByText('Ovo je demonstracijski oglas.')).toBeVisible();

  // Inline gallery: arrows/thumbnails move the main photograph.
  const counter = page.locator('[aria-roledescription="galerija"]').getByText(/^\d+ \/ 7$/);
  await expect(counter).toHaveText('1 / 7');
  await page.getByRole('button', { name: 'Prikaži fotografiju 3 od 7' }).click();
  await expect(counter).toHaveText('3 / 7');

  const trigger = page.getByRole('button', { name: /Sve fotografije/ });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /Fotografije/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('3 / 7')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('4 / 7')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByText('7 / 7')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('saved properties persist and update the menu counter', async ({ page }) => {
  await page.goto('/sacuvano');
  await expect(page.getByRole('heading', { name: 'Još nemate sačuvanih nekretnina' })).toBeVisible();

  await page.goto('/prodaja');
  await page.getByRole('button', { name: /Sačuvaj nekretninu: Dvosoban stan sa terasom u Bečićima/ }).click();
  // The accessible name switches to the "remove" action once saved.
  await expect(page.getByRole('button', { name: /Ukloni iz sačuvanih: Dvosoban stan sa terasom/ })).toHaveAttribute('aria-pressed', 'true');
  // Saved properties are reached through the header menu (no counter in the visible header).
  await page.getByRole('button', { name: 'Otvori meni' }).click();
  await expect(page.getByRole('dialog', { name: 'Glavna navigacija' }).getByRole('link', { name: 'Sačuvano (1)' })).toBeVisible();
  await page.keyboard.press('Escape');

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
  // An agency e-mail is configured, so the form hands over to the visitor's mail client (never claims delivery).
  await expect(page.getByText('Otvoren je vaš e-mail program')).toBeVisible();
});

test('header menu is an accessible dialog on every screen size', async ({ page }) => {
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

test('header is transparent over the hero and turns solid and compact on scroll', async ({ page }) => {
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header).toHaveCSS('position', 'fixed');
  await expect(header).toHaveAttribute('data-state', 'transparent');
  await expect(header).toHaveCSS('background-color', 'rgba(255, 255, 255, 0)');
  // Only logo, contact action and menu button are visible in the header.
  await expect(header.getByRole('link', { name: 'Kontakt' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Otvori meni' })).toBeVisible();
  await expect(header.getByRole('link', { name: /Sačuvano/ })).toHaveCount(0);

  const full = (await header.boundingBox())!;
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(header).toHaveAttribute('data-state', 'solid');
  await expect(header).toHaveAttribute('data-size', 'compact');
  await expect(header).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect.poll(async () => (await header.boundingBox())!.height).toBeLessThan(full.height - 8);

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(header).toHaveAttribute('data-state', 'transparent');
  await expect(header).toHaveAttribute('data-size', 'full');
  await expect.poll(async () => (await header.boundingBox())!.height).toBe(full.height);

  // Other pages: always solid; a spacer keeps content below the fixed bar.
  await page.goto('/prodaja');
  await expect(header).toHaveAttribute('data-state', 'solid');
  const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
  expect(title.y).toBeGreaterThan(full.height);
});

test('hero starts at the top, leaves the search visible and downloads one photo', async ({ page }, testInfo) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/images/hero/')) requested.push(request.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(requested).toHaveLength(1);
  expect(requested[0]).toContain(isMobile(testInfo) ? '/vertical' : '/horizontal');

  const viewport = page.viewportSize()!;
  // Measure the photo's frame: the <img> inside it is scaled by the slow zoom-in.
  const photo = (await page.locator('section[aria-labelledby="hero-title"] > div:has(picture)').boundingBox())!;
  expect(photo.y).toBe(0);
  expect(photo.width).toBe(viewport.width);
  expect(photo.height).toBeLessThan(viewport.height);
  // Photo + search fill the first screen: the search panel ends just above its bottom edge.
  const search = (await page.getByRole('search', { name: 'Pretraga nekretnina' }).boundingBox())!;
  expect(search.y + search.height).toBeLessThanOrEqual(viewport.height);
  expect(search.y + search.height).toBeGreaterThan(viewport.height - 48);
});

test('unknown property returns 404', async ({ page }) => {
  const response = await page.goto('/nekretnine/ne-postoji');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Oglas nije pronađen' })).toBeVisible();
});

test('no horizontal overflow at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ['/', '/nekretnine', '/prodaja', '/nekretnine/demo-penthouse-rozino-budva', '/o-nama', '/kontakt', '/sacuvano']) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
