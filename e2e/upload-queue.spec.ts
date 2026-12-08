// Faza 7, stavka 2: 10 fotografija odjednom kroz UI u Chromium-u i WebKit-u, uz pun red obrade na serveru.
//  (a) pravi pritisak: pozadinski paralelni uploadi 12 MP pune red (MAX_QUEUE) pa UI dobija stvarne 503;
//  (b) preglednik 503 prije čitanja tijela vidi kao mrežnu grešku: prvi pokušaj svakog fajla se prekida (connectionreset),
//      klijent ponavlja sa ISTIM uploadId.
// Dokaz u oba slučaja: svih 10 fotografija na kraju postoji u oglasu, bez duplikata (jedinstveni uploadId, 10 kartica).
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Request } from '@playwright/test';
import sharp from 'sharp';

const STORAGE = 'data/e2e-auth/owner.json';
test.use({ storageState: STORAGE });
test.describe.configure({ mode: 'serial' });

const RAW = ['horizontal1.jpg', 'horizontal2.jpg', 'horizontal3.jpeg', 'horizontal4.jpeg'].map((f) => `docs/assets/raw/${f}`);
const small = (i: number) => sharp(RAW[i % RAW.length]!).resize(1600, 1067, { fit: 'cover', position: i % 2 ? 'left' : 'right' }).jpeg({ quality: 80 }).toBuffer();
const big = (i: number) => sharp(RAW[i % RAW.length]!).resize(4000, 3000, { fit: 'cover' }).jpeg({ quality: 95 }).toBuffer();

async function newDraft(page: Page, title: string): Promise<string> {
  await page.goto('/admin/nekretnine/nova');
  const L = (label: string) => page.locator('main').getByLabel(label, { exact: true });
  await L('Naslov').fill(title);
  await L('Sažetak').fill('Probni sažetak oglasa za e2e red obrade.');
  await L('Vrsta ponude').selectOption('sale');
  await L('Tip nekretnine').selectOption('apartment');
  await L('Struktura').selectOption('two-bedroom');
  await L('Grad').selectOption('budva');
  await L('Površina (m²)').fill('61');
  await L('Cijena (€)').fill('180000');
  await page.getByRole('button', { name: 'Sačuvaj nacrt' }).click();
  await expect(page).toHaveURL(/\/admin\/nekretnine\/[0-9a-f-]{36}\?novo=1/);
  return /nekretnine\/([0-9a-f-]{36})/.exec(page.url())![1]!;
}

const cookieHeader = () => (JSON.parse(readFileSync(STORAGE, 'utf8')) as { cookies: { name: string; value: string }[] }).cookies.map((c) => `${c.name}=${c.value}`).join('; ');

/** Pozadinski talasi paralelnih 12 MP uploada na DRUGI oglas: drže red obrade punim dok se ne zaustavi. */
function startPressure(base: string, propertyId: string, bodies: Buffer[]) {
  let stop = false;
  const statuses: number[] = [];
  const run = (async () => {
    while (!stop) {
      const wave = await Promise.all(Array.from({ length: 8 }, (_, i) =>
        fetch(`${base}/api/admin/photos?propertyId=${propertyId}&uploadId=${crypto.randomUUID()}`, { method: 'POST', headers: { cookie: cookieHeader(), origin: new URL(base).origin }, body: new Uint8Array(bodies[i % bodies.length]!) })
          .then(async (r) => { await r.arrayBuffer(); return r.status; }, () => 0)));
      statuses.push(...wave);
      await new Promise((r) => setTimeout(r, 400));
    }
  })();
  return { statuses, stop: async () => { stop = true; await run; } };
}

function track(page: Page) {
  const attempts = new Map<string, number>(); // uploadId → broj pokušaja
  const responses: number[] = [];
  const failed: string[] = [];
  const idOf = (r: Request) => new URL(r.url()).searchParams.get('uploadId')!;
  page.on('request', (r) => { if (r.url().includes('/api/admin/photos') && r.method() === 'POST') attempts.set(idOf(r), (attempts.get(idOf(r)) ?? 0) + 1); });
  page.on('response', (r) => { if (r.url().includes('/api/admin/photos') && r.request().method() === 'POST') responses.push(r.status()); });
  page.on('requestfailed', (r) => { if (r.url().includes('/api/admin/photos')) failed.push(r.failure()?.errorText ?? 'failed'); });
  return { attempts, responses, failed };
}

async function pick10(page: Page) {
  const files = await Promise.all(Array.from({ length: 10 }, async (_, i) => ({ name: `foto-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: await small(i) })));
  await page.getByTestId('photo-input').setInputFiles(files);
}

test('pun red na serveru: 10 fotografija kroz UI, 503 se ponavlja sa istim uploadId, svih 10 bez duplikata', async ({ page, browserName, baseURL }, testInfo) => {
  test.setTimeout(240_000);
  const propertyId = await newDraft(page, `E2E red ${browserName} pritisak`);
  const other = await (async () => { const p = await page.context().newPage(); const id = await newDraft(p, `E2E red ${browserName} pozadina`); await p.close(); return id; })();
  const t = track(page);
  const bodies = await Promise.all([0, 1, 2, 3].map(big));
  const pressure = startPressure(baseURL!, other, bodies);
  await page.goto(`/admin/nekretnine/${propertyId}`);
  await pick10(page);
  const list = page.getByRole('list', { name: 'Slanje fotografija' });
  await expect(list.locator('li[data-status="done"]')).toHaveCount(10, { timeout: 200_000 });
  await pressure.stop();
  await expect(page.getByTestId('photo-card')).toHaveCount(10);
  await page.reload();
  await expect(page.getByTestId('photo-card')).toHaveCount(10);
  const busy = t.responses.filter((s) => s === 503).length;
  const netFail = t.failed.length;
  testInfo.annotations.push({ type: 'upload-queue', description: `${browserName}: 503=${busy}, mrežnih grešaka=${netFail}, pritisak (pozadina) 201=${pressure.statuses.filter((s) => s === 201).length} 503=${pressure.statuses.filter((s) => s === 503).length}, pokušaja po fajlu=${[...t.attempts.values()].join(',')}` });
  console.log(`[upload-queue pritisak ${browserName}] UI odgovori: ${t.responses.join(',')}; mrežne greške: ${netFail}; pokušaji po uploadId: ${[...t.attempts.values()].join(',')}; pozadina 201=${pressure.statuses.filter((s) => s === 201).length} 503=${pressure.statuses.filter((s) => s === 503).length}`);
  expect(t.attempts.size).toBe(10); // 10 različitih uploadId, bez novih pri ponavljanju
  expect(t.responses.filter((s) => s === 201 || s === 200)).toHaveLength(10);
  expect(busy + netFail, 'pritisak je morao izazvati bar jedno ponavljanje').toBeGreaterThan(0);
});

test('503 prije čitanja tijela viđen kao mrežna greška: prvi pokušaj svakog fajla pada, ponavlja se sa istim uploadId', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  const propertyId = await newDraft(page, `E2E red ${browserName} mreza`);
  const seen = new Map<string, number>();
  await page.route('**/api/admin/photos?*', async (route) => {
    const id = new URL(route.request().url()).searchParams.get('uploadId')!;
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    if (n === 1) return route.abort('connectionreset');
    return route.continue();
  });
  const t = track(page);
  await pick10(page);
  const list = page.getByRole('list', { name: 'Slanje fotografija' });
  await expect(list.locator('li[data-status="done"]')).toHaveCount(10, { timeout: 200_000 });
  await expect(page.getByTestId('photo-card')).toHaveCount(10);
  await page.reload();
  await expect(page.getByTestId('photo-card')).toHaveCount(10);
  console.log(`[upload-queue mreza ${browserName}] pokušaji po uploadId: ${[...seen.values()].join(',')}; odgovori: ${t.responses.join(',')}`);
  expect(seen.size).toBe(10);
  expect([...seen.values()]).toEqual(Array(10).fill(2));
  expect(t.responses).toEqual(Array(10).fill(201));
});
