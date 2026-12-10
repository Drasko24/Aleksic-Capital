// Nalaz 9: /media (readVariant) ne prati simlinkove ni izvan ni unutar UPLOADS_DIR.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readVariant } from '@/lib/server/storage';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
let base: string;
let root: string;
let outside: string;

beforeAll(() => {
  base = mkdtempSync(path.join(tmpdir(), 'ac-symlink-'));
  root = path.join(base, 'uploads');
  outside = path.join(base, 'outside');
  mkdirSync(path.join(root, 'properties', 'p1'), { recursive: true });
  mkdirSync(path.join(root, 'properties', 'real'), { recursive: true });
  mkdirSync(outside);
  writeFileSync(path.join(outside, 'secret.txt'), 'TAJNA');
  writeFileSync(path.join(root, 'properties', 'p1', `${U1}-480.webp`), 'SLIKA');
  symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'properties', 'p1', `${U2}-480.webp`)); // fajl izvan korijena
  symlinkSync(path.join(root, 'properties', 'p1', `${U1}-480.webp`), path.join(root, 'properties', 'p1', `${U3}-480.webp`)); // simlink unutar korijena
  writeFileSync(path.join(outside, `${U1}-480.webp`), 'IZVAN');
  symlinkSync(outside, path.join(root, 'properties', 'linkdir')); // simlinkovan direktorijum
  process.env.UPLOADS_DIR = root;
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('readVariant i simlinkovi', () => {
  it('običan fajl se čita', async () => {
    expect((await readVariant(`properties/p1/${U1}`, 480))?.toString()).toBe('SLIKA');
  });
  it('simlink na fajl izvan korijena: null', async () => {
    expect(await readVariant(`properties/p1/${U2}`, 480)).toBeNull();
  });
  it('simlink na fajl unutar korijena: null', async () => {
    expect(await readVariant(`properties/p1/${U3}`, 480)).toBeNull();
  });
  it('simlinkovan direktorijum koji izlazi iz korijena: null', async () => {
    expect(await readVariant(`properties/linkdir/${U1}`, 480)).toBeNull();
  });
  it('nepostojeći fajl: null', async () => {
    expect(await readVariant(`properties/p1/44444444-4444-4444-8444-444444444444`, 480)).toBeNull();
  });
  it('UPLOADS_DIR koji je sam simlink radi normalno', async () => {
    const linkRoot = path.join(base, 'uploads-link');
    symlinkSync(root, linkRoot);
    process.env.UPLOADS_DIR = linkRoot;
    expect((await readVariant(`properties/p1/${U1}`, 480))?.toString()).toBe('SLIKA');
    process.env.UPLOADS_DIR = root;
  });
});
