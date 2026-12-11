import { describe, expect, it, vi } from 'vitest';
import { newUploadId, RETRY_BUDGET_MS, retryDelayMs, uploadWithRetry, validateFile, type SendResult } from './upload-client';

const res = (status: number, body: SendResult['body'] = null, retryAfterSec: number | null = null): SendResult => ({ status, body, retryAfterSec });

describe('validateFile', () => {
  it('prihvata JPEG/PNG/WebP do 15 MB; odbija HEIC, prazno, preveliko i druge tipove', () => {
    expect(validateFile({ name: 'a.jpg', size: 1000, type: 'image/jpeg' })).toBeNull();
    expect(validateFile({ name: 'a.png', size: 15 * 1024 * 1024, type: 'image/png' })).toBeNull();
    expect(validateFile({ name: 'IMG_1.HEIC', size: 1000, type: '' })).toMatch(/HEIC/);
    expect(validateFile({ name: 'x.jpg', size: 1000, type: 'image/heic' })).toMatch(/HEIC/);
    expect(validateFile({ name: 'a.jpg', size: 0, type: 'image/jpeg' })).toMatch(/prazan/);
    expect(validateFile({ name: 'a.jpg', size: 15 * 1024 * 1024 + 1, type: 'image/jpeg' })).toMatch(/15 MB/);
    expect(validateFile({ name: 'a.gif', size: 10, type: 'image/gif' })).toMatch(/JPEG, PNG i WebP/);
  });
});

describe('newUploadId', () => {
  it('je UUID v4 i radi bez crypto.randomUUID (http://<LAN IP> nije siguran kontekst)', () => {
    const insecure = { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) } as Pick<Crypto, 'getRandomValues'>;
    const a = newUploadId(insecure);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newUploadId(insecure)).not.toBe(a);
  });
});

describe('uploadWithRetry', () => {
  const sleep = vi.fn(async () => {});
  it('uspjeh i duplikat (200) su uspjeh', async () => {
    expect(await uploadWithRetry(async () => res(201, { id: 'x' }), { sleep })).toEqual({ ok: true, duplicate: false, warning: undefined });
    expect(await uploadWithRetry(async () => res(200, { id: 'x', duplicate: true }), { sleep })).toMatchObject({ ok: true, duplicate: true });
  });
  it('503 se ponavlja dok zbir čekanja ne potroši budžet (~90 s), Retry-After je donja granica, pa je greška koja se može ponoviti ručno', async () => {
    const waits: number[] = [];
    const send = vi.fn(async () => res(503, null, 3));
    const r = await uploadWithRetry(send, { sleep: async (ms) => void waits.push(ms), rnd: () => 0 });
    const total = waits.reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(RETRY_BUDGET_MS);
    expect(total).toBeGreaterThan(RETRY_BUDGET_MS - 10_000);
    expect(waits.slice(0, 5)).toEqual([3000, 3000, 4000, 8000, 10000]); // max(Retry-After, eksponencijalno), cap 10 s
    expect(send).toHaveBeenCalledTimes(waits.length + 1);
    expect(r).toMatchObject({ ok: false, retryable: true });
  });
  it('503 koji se povuče nakon mnogo pokušaja (pun red) na kraju ipak uspije, uvijek isti poziv', async () => {
    const send = vi.fn();
    for (let i = 0; i < 9; i += 1) send.mockResolvedValueOnce(res(503, null, 3));
    send.mockResolvedValueOnce(res(201, {}));
    expect(await uploadWithRetry(send, { sleep, rnd: () => 0 })).toMatchObject({ ok: true });
    expect(send).toHaveBeenCalledTimes(10);
  });
  it('jitter samo produžava čekanje (do +50%), nikad ispod Retry-After', () => {
    expect(retryDelayMs(1, 3, () => 0)).toBe(3000);
    expect(retryDelayMs(1, 3, () => 1)).toBe(4500);
    expect(retryDelayMs(2, null, () => 0)).toBe(2000);
    expect(retryDelayMs(9, 99, () => 0)).toBe(10_000);
  });
  it('503 pa uspjeh', async () => {
    const send = vi.fn().mockResolvedValueOnce(res(503, null, 2)).mockResolvedValueOnce(res(201, {}));
    expect(await uploadWithRetry(send, { sleep })).toMatchObject({ ok: true });
  });
  it('mrežna greška: ponavlja se do isteka budžeta, svaki put isti poziv (isti uploadId u zatvaraču)', async () => {
    const send = vi.fn(async () => {
      throw new Error('network');
    });
    const waits: number[] = [];
    const r = await uploadWithRetry(send, { sleep: async (ms) => void waits.push(ms), rnd: () => 0 });
    expect(waits.slice(0, 5)).toEqual([1000, 2000, 4000, 8000, 10000]);
    expect(waits.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(RETRY_BUDGET_MS);
    expect(send).toHaveBeenCalledTimes(waits.length + 1);
    expect(r).toMatchObject({ ok: false, retryable: true });
  });
  it('4xx se ne ponavlja automatski i nosi poruku servera', async () => {
    const send = vi.fn(async () => res(400, { error: 'heic', message: 'HEIC format nije podržan.' }));
    const r = await uploadWithRetry(send, { sleep });
    expect(send).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ ok: false, message: 'HEIC format nije podržan.', retryable: false });
    expect(await uploadWithRetry(async () => res(401), { sleep })).toMatchObject({ ok: false, message: expect.stringMatching(/Sesija/) });
  });
});
