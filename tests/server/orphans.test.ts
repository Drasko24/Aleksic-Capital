// orphans: jezgro skripte (dry-run podrazumijevano, minimalna starost, zaštita aktivnih uploada, ograničenje na storage).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error JS modul bez tipova
import { deleteOrphans, findOrphans, MIN_AGE_FLOOR_MS, resolveStorage } from '../../scripts/lib/orphans.mjs';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
let root: string;
let props: string;
const HOUR = 3_600_000;

function put(rel: string, ageMs: number) {
  const f = path.join(props, rel);
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, 'x');
  const t = (Date.now() - ageMs) / 1000;
  utimesSync(f, t, t);
  return f;
}
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'ac-orph-'));
  props = path.join(root, 'properties');
  mkdirSync(props);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('findOrphans', () => {
  it('razlikuje referencirane, orphan, premlade i „nedostaje“; ignoriše tuđe fajlove', async () => {
    put(`p1/${U1}-480.webp`, 5 * HOUR); // u bazi
    const orphan = put(`p1/${U2}-480.webp`, 5 * HOUR); // orphan
    const young = put(`p1/${U3}-480.webp`, 60_000); // aktivan upload: premlad
    const tmp = put(`p1/${U2}-960.webp.${U3}.tmp`, 5 * HOUR); // ostatak prekinutog upisa
    put('p1/notes.txt', 5 * HOUR); // nije oblik varijante: ignoriše se
    const r = await findOrphans({ props, dbKeys: new Set([`properties/p1/${U1}`, 'properties/p9/missing']), minAgeMs: HOUR });
    expect(r.orphans.map((o: { file: string }) => o.file).sort()).toEqual([orphan, tmp].sort());
    expect(r.tooYoung.map((o: { file: string }) => o.file)).toEqual([young]);
    expect(r.missing).toEqual(['properties/p9/missing']);
  });
  it('minimalna starost ne može biti ispod praga', async () => {
    await expect(findOrphans({ props, dbKeys: new Set(), minAgeMs: MIN_AGE_FLOOR_MS - 1 })).rejects.toThrow(/Minimalna starost/);
  });
  it('simboličke veze se ne prate', async () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'ac-out-'));
    writeFileSync(path.join(outside, `${U1}-480.webp`), 'x');
    symlinkSync(outside, path.join(props, 'linked'));
    const r = await findOrphans({ props, dbKeys: new Set(), minAgeMs: HOUR });
    expect(r.scanned).toBe(0);
    rmSync(outside, { recursive: true, force: true });
  });
});

describe('deleteOrphans', () => {
  it('briše samo orphan fajlove; ključ upisan u međuvremenu se preskače; ništa izvan storage-a', async () => {
    const a = put(`p1/${U1}-480.webp`, 5 * HOUR);
    const b = put(`p1/${U2}-480.webp`, 5 * HOUR);
    const keep = put(`p1/${U3}-480.webp`, 5 * HOUR);
    const outside = path.join(root, 'izvan.webp');
    writeFileSync(outside, 'x');
    const r = await findOrphans({ props, dbKeys: new Set([`properties/p1/${U3}`]), minAgeMs: HOUR });
    const res = await deleteOrphans({
      props,
      orphans: [...r.orphans, { file: outside, key: null, tmp: false, mtimeMs: 0, size: 1 }],
      stillOrphan: async (key: string) => key !== `properties/p1/${U2}`, // U2 je upravo upisan u bazu
    });
    expect(res.deleted).toBe(1);
    expect(existsSync(a)).toBe(false);
    expect(existsSync(b)).toBe(true);
    expect(existsSync(keep)).toBe(true);
    expect(existsSync(outside)).toBe(true);
    expect(res.skipped.map((s: { reason: string }) => s.reason).sort()).toEqual(['izvan storage direktorijuma', 'ključ je u međuvremenu upisan u bazu']);
  });
});

describe('resolveStorage', () => {
  it('odbija /, home, prazno i direktorijum bez properties/', async () => {
    await expect(resolveStorage('/')).rejects.toThrow();
    await expect(resolveStorage(process.env.HOME!)).rejects.toThrow();
    await expect(resolveStorage('')).rejects.toThrow();
    const bare = mkdtempSync(path.join(tmpdir(), 'ac-bare-'));
    await expect(resolveStorage(bare)).rejects.toThrow(/properties/);
    rmSync(bare, { recursive: true, force: true });
    expect((await resolveStorage(root)).props).toContain('properties');
  });
});

describe('CLI', () => {
  const run = (args: string[], env: Record<string, string | undefined>) =>
    spawnSync(process.execPath, [path.resolve('scripts/orphans.mjs'), ...args], {
      cwd: root, // bez .env u radnom direktorijumu: skripta ne smije posegnuti za pravom bazom
      env: { ...process.env, DATABASE_URL: undefined, UPLOADS_DIR: undefined, ...env },
      encoding: 'utf8',
    });
  it('nepoznata zastavica i premala starost se odbijaju; bez DATABASE_URL izlaz 1 (bez ispisa tajni)', () => {
    expect(run(['--force'], { DATABASE_URL: 'postgres://x', UPLOADS_DIR: root }).status).toBe(2);
    const noDb = run([], { UPLOADS_DIR: root });
    expect(noDb.status).toBe(1);
    expect(noDb.stderr).not.toMatch(/postgres:\/\//);
  });
});
