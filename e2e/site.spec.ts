import { expect, test } from '@playwright/test';
import { activeHeroVariant, heroVariants } from '../src/config/hero';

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
  // With "Sve" only the monthly (rental) price chips are offered, never purchase prices, and choosing
  // one narrows the search to rentals.
  const prices = search.getByRole('group', { name: /Cijena do/ });
  await expect(prices.getByRole('button', { name: '600 €' })).toBeVisible();
  await expect(prices.getByRole('button', { name: '80.000 €' })).toHaveCount(0);
  await prices.getByRole('button', { name: '600 €' }).click();
  await expect(prices.getByRole('button', { name: '600 €' })).toHaveAttribute('aria-pressed', 'true');
  await search.getByRole('button', { name: /Pretraži/ }).click();
  await expect(page).toHaveURL(/\/izdavanje\?cijenaDo=600$/);
  // Demo rentals: 430, 480, 620 and 950 € per month → two at or below 600 €.
  await expect(page.locator('#results-count')).toContainText('2');
});

test('homepage city search leads to a sale catalog with only that city', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('search', { name: 'Pretraga nekretnina' });
  await search.getByRole('radio', { name: 'Prodaja' }).check();
  await search.getByLabel('Grad').selectOption('tivat');
  await search.getByRole('button', { name: /Pretraži/ }).click();
  await expect(page).toHaveURL(/\/prodaja\?grad=tivat/);
  // Demo sales in Tivat: one available and one reserved listing (the rental in Tivat is not a sale).
  await expect(page.locator('#results-count')).toContainText('2');
  const cards = page.locator('article');
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) await expect(card).toContainText('Tivat');
});

test('all-properties catalog: offer type, additional filters and filter tags', async ({ page }) => {
  await page.goto('/nekretnine');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sve nekretnine');
  await expect(page.locator('#results-count')).toContainText('14');
  await page.getByRole('navigation', { name: 'Vrsta ponude' }).getByRole('link', { name: /Izdavanje/ }).click();
  await expect(page).toHaveURL(/\/izdavanje$/);
  await expect(page.locator('#results-count')).toContainText('4');

  // Additional filters live in the "Svi filteri" drawer and apply with its confirm button.
  await page.goto('/nekretnine?grad=budva');
  await page.getByRole('button', { name: /Svi filteri/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Svi filteri' });
  await drawer.getByRole('group', { name: 'Kupatila' }).getByRole('button', { name: '2+' }).click();
  await drawer.getByRole('button', { name: /^Prikaži \d+/ }).click();
  await expect(page).toHaveURL(/kupatila=2/);
  await expect(page.locator('#results-count')).toContainText('1');
  await page.getByRole('button', { name: /Kupatila: 2\+/ }).click();
  await expect(page).not.toHaveURL(/kupatila/);
  await expect(page).toHaveURL(/grad=budva/);
});

test('catalog filters, sorting and empty state use the URL', async ({ page }) => {
  await page.goto('/prodaja');
  await expect(page.locator('#results-count')).toContainText('10');

  await page.getByLabel('Sortiranje').selectOption('price-asc');
  await expect(page).toHaveURL(/sortiranje=cijena-rastuce/);
  const prices = await page.locator('article [class*="amount"]').allTextContents();
  const numbers = prices.map((p) => Number(p.replace(/\D/g, '')));
  expect(numbers.length).toBeGreaterThan(1);
  expect(numbers).toEqual([...numbers].sort((a, b) => a - b));

  // Every filter beyond the top bar lives in the "Svi filteri" drawer; its confirm button applies them.
  await page.getByRole('button', { name: /Svi filteri/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Svi filteri' });
  await expect(drawer).toBeVisible();
  await drawer.getByRole('group', { name: 'Struktura' }).getByRole('button', { name: 'Jednosoban' }).click();
  await drawer.getByRole('group', { name: 'Pogodnosti' }).getByRole('button', { name: 'Lift' }).click();
  await drawer.getByRole('button', { name: /^Prikaži \d+/ }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/struktura=jednosoban/);
  await expect(page).toHaveURL(/pogodnosti=lift/);
  await expect(page).toHaveURL(/sortiranje=cijena-rastuce/);

  // Impossible combination → empty state with reset.
  await page.goto('/prodaja?grad=bar&cijenaDo=50000');
  await expect(page.getByRole('heading', { name: /Nema nekretnina/ })).toBeVisible();
  await page.getByRole('link', { name: 'Poništi filtere' }).last().click();
  await expect(page).toHaveURL(/\/prodaja$/);
});

test('detail page gallery opens, navigates by keyboard and restores focus', async ({ page }, testInfo) => {
  await page.goto('/nekretnine/demo-jednosoban-stan-seljanovo-tivat');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jednosoban stan sa dizajniranim enterijerom u Seljanovu');
  await expect(page.getByText('Ovo je demonstracijski oglas.')).toBeVisible();

  // Desktop shows a photo grid (any tile opens the viewer at that photo); the phone shows a swipe track
  // where the arrow keys move the current slide and its enlarge button opens the viewer.
  const trigger = page.getByRole('button', { name: /^Uvećaj fotografiju 3 od 7/ });
  if (isMobile(testInfo)) {
    const gallery = page.locator('[aria-roledescription="galerija"]');
    await expect(gallery.getByText('1 / 7', { exact: true })).toBeVisible();
    // Arrow keys are handled while focus is inside the gallery: start from the current slide's button.
    await gallery.getByRole('button', { name: /^Uvećaj fotografiju 1 od 7/ }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(gallery.getByText('3 / 7', { exact: true })).toBeVisible();
  }
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: /Fotografije/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('3 / 7 fotografija')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('4 / 7 fotografija')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByText('7 / 7 fotografija')).toBeVisible();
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

test('header is transparent over the hero and turns solid and compact on scroll', async ({ page }, testInfo) => {
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header).toHaveCSS('position', 'fixed');
  await expect(header).toHaveAttribute('data-state', 'transparent');
  // The bar background is its own layer (::before): fully transparent over the hero.
  const bar = () => header.evaluate((el) => { const s = getComputedStyle(el, '::before'); return { opacity: s.opacity, color: s.backgroundColor }; });
  await expect.poll(bar).toMatchObject({ opacity: '0' });
  // Logo, contact action and menu button on every screen; wide screens also show the text navigation.
  await expect(header.getByRole('link', { name: 'Kontakt' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Otvori meni' })).toBeVisible();
  await expect(header.getByRole('link', { name: /Sačuvano/ })).toHaveCount(isMobile(testInfo) ? 0 : 1);

  const full = (await header.boundingBox())!;
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(header).toHaveAttribute('data-state', 'solid');
  await expect(header).toHaveAttribute('data-size', 'compact');
  await expect.poll(bar).toEqual({ opacity: '1', color: 'rgb(255, 255, 255)' });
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
  // Only the active photograph of the hero pair loads for this screen. The other theme's photograph is
  // fetched in idle time a few seconds after load, or when the theme toggle is approached (HeroMedia warm-up), and other sections may also use files from
  // /images/hero/, so the check is limited to the hero pair of src/config/hero.ts.
  const variant = heroVariants[activeHeroVariant];
  const mobile = isMobile(testInfo);
  const dayName = (mobile ? variant.mobile : variant.desktop).image;
  const otherOrientation = (mobile ? variant.desktop : variant.mobile).image;
  const nightName = variant.night && (mobile ? variant.night.mobile : variant.night.desktop).image;
  const requested: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/images/hero/')) requested.push(request.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const named = (name: string) => requested.filter((url) => url.includes(`/images/hero/${name}-`));
  expect(named(dayName)).toHaveLength(1);
  expect(named(otherOrientation)).toHaveLength(0);
  if (nightName) expect(named(nightName).length).toBeLessThanOrEqual(1);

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

test.describe('prijava osoblja (faza 4)', () => {
  test('gost na /admin dobija 404 i ostaje na /admin (bez automatskog preusmjeravanja na prijavu), bez sadržaja admin stranice', async ({ page }) => {
    const res = await page.goto('/admin');
    expect(res?.status()).toBe(404);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText('Administracija')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Prijava' })).toHaveCount(0);
  });

  test('pogrešna prijava prikazuje poruku i ne otkriva da li nalog postoji', async ({ page }) => {
    await page.goto('/adminSs');
    await page.getByLabel('Email').fill('nepoznat@p4test.invalid');
    await page.getByLabel('Lozinka').fill('pogresna-lozinka-1');
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await expect(page.locator('#sadrzaj').getByRole('alert')).toHaveText(/Neispravan email ili lozinka|Previše pokušaja/);
    await expect(page).toHaveURL(/\/adminSs/);
  });

  test('stranica prijave nema horizontalni overflow na 320 px i nije indeksirana', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/adminSs');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});

test.describe('prethodno učitavanje naslovne fotografije detalja', () => {
  // Kartica (480 px varijanta) i detalj (960 px na 1440) traže različite fajlove, pa se preload vidi kao zaseban zahtjev.
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1280, 'hover postoji samo na desktopu');

  test('hover na karticu učitava fotografiju detalja; klik je uzima iz keša', async ({ page }) => {
    await page.goto('/prodaja');
    const card = page.locator('article').filter({ has: page.locator('a[href^="/nekretnine/"]') }).first();
    await card.scrollIntoViewIfNeeded();
    const detailCover = page.waitForRequest((r) => /\/media\/.+-960\.webp/.test(r.url()));
    await card.hover();
    const url = (await detailCover).url();
    await expect.poll(() => page.evaluate((u) => performance.getEntriesByName(u).length, url)).toBeGreaterThan(0);
    // Sačekaj da se preload završi (slika je u kešu), pa tek onda navigiraj.
    await expect.poll(() => page.evaluate((u) => (performance.getEntriesByName(u)[0] as PerformanceResourceTiming | undefined)?.responseEnd ?? 0, url)).toBeGreaterThan(0);

    await card.locator('a[href^="/nekretnine/"]').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const hero = page.locator('[aria-roledescription="galerija"] img').first();
    await expect(hero).toBeVisible();
    await expect.poll(() => hero.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);
    // Isti URL; detalj ga ne traži s mreže: posljednji zapis o resursu nema prenesenih bajtova.
    expect(await hero.evaluate((el) => (el as HTMLImageElement).currentSrc)).toBe(url);
    const transfer = await page.evaluate((u) => performance.getEntriesByName(u).map((e) => (e as PerformanceResourceTiming).transferSize), url);
    expect(transfer.length).toBeGreaterThan(0);
    expect(transfer.slice(1).every((t) => t === 0)).toBe(true);
  });

  test('uz uštedu podataka ili 2g nema preventivnog učitavanja', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' } }));
    const detailCover: string[] = [];
    page.on('request', (r) => { if (/\/media\/.+-960\.webp/.test(r.url())) detailCover.push(r.url()); });
    await page.goto('/prodaja');
    const card = page.locator('article').filter({ has: page.locator('a[href^="/nekretnine/"]') }).first();
    await card.hover();
    await page.waitForTimeout(1200);
    expect(detailCover).toEqual([]);
  });
});

test('kartice imaju blur placeholder kao pozadinu fotografije', async ({ page }) => {
  await page.goto('/prodaja');
  const img = page.locator('article img').first();
  await expect(img).toHaveCSS('background-image', /^url\("data:image\/webp;base64,/);
});
