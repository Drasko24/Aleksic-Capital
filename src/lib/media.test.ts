import { describe, expect, it } from 'vitest';
import imageLoader, { IMAGE_WIDTHS, maxVariantWidth, mediaSrc, pickVariantWidth, variantWidths } from './media';

const KEY = 'properties/p1/0b9a7d5e-1c2d-4e3f-8a9b-0c1d2e3f4a5b';

/** Svi fajlovi koje loader smije tražiti za izvornik date širine. */
const exists = (originalWidth: number) => new Set(variantWidths(originalWidth));
const loaded = (src: string, width: number) => imageLoader({ src, width });
const widthOf = (url: string) => Number(/-(\d+)\.webp$/.exec(url)?.[1]);

describe('variantWidths / mediaSrc', () => {
  it('izvornik 1200 px: varijante 480, 640 i 960, mw=960', () => {
    expect(variantWidths(1200)).toEqual([480, 640, 960]);
    expect(mediaSrc(KEY, 1200)).toBe(`/media/${KEY}?mw=960`);
  });
  it('izvornik tačno na fiksnoj širini ima tu varijantu', () => {
    expect(variantWidths(1920)).toEqual([480, 640, 960, 1440, 1920]);
    expect(variantWidths(4000)).toEqual([...IMAGE_WIDTHS]);
  });
  it('izvornik uži od 480 px: jedna varijanta u izvornoj širini', () => {
    expect(variantWidths(300)).toEqual([300]);
    expect(maxVariantWidth(300)).toBe(300);
    expect(mediaSrc(KEY, 300)).toBe(`/media/${KEY}?mw=300`);
  });
});

describe('loader za /media', () => {
  it('izvornik 1200 px: za tražene 640/1080/1920 vraća samo postojeće varijante', () => {
    const src = mediaSrc(KEY, 1200);
    const out = [640, 1080, 1920].map((w) => loaded(src, w));
    expect(out).toEqual([`/media/${KEY}-640.webp`, `/media/${KEY}-960.webp`, `/media/${KEY}-960.webp`]);
    for (const url of out) expect(exists(1200).has(widthOf(url))).toBe(true);
  });
  it('bira najmanju varijantu ≥ tražene, ograničenu sa mw', () => {
    const src = mediaSrc(KEY, 4000);
    expect(widthOf(loaded(src, 100))).toBe(480);
    expect(widthOf(loaded(src, 480))).toBe(480);
    expect(widthOf(loaded(src, 481))).toBe(640);
    expect(widthOf(loaded(src, 641))).toBe(960);
    expect(widthOf(loaded(src, 1080))).toBe(1440);
    expect(widthOf(loaded(src, 2560))).toBe(2560);
    expect(widthOf(loaded(src, 3840))).toBe(2560);
  });
  it('nikad ne traži nepostojeći fajl, za sve izvorne širine i sve tražene širine', () => {
    const requested = [96, 160, 240, 320, 390, 480, 640, 768, 1024, 1280, 1440, 1920, 2560, 3840];
    for (const original of [1, 120, 300, 479, 480, 481, 959, 960, 1200, 1440, 1919, 1920, 2559, 2560, 6000]) {
      for (const w of requested) {
        expect(exists(original).has(widthOf(loaded(mediaSrc(KEY, original), w))), `${original}→${w}`).toBe(true);
      }
    }
  });
  it('izvornik uži od 480 px: uvijek jedina varijanta', () => {
    for (const w of [96, 480, 1920]) expect(loaded(mediaSrc(KEY, 300), w)).toBe(`/media/${KEY}-300.webp`);
  });
  it('bez valjanog mw pada na najmanju fiksnu širinu', () => {
    expect(loaded(`/media/${KEY}`, 1920)).toBe(`/media/${KEY}-480.webp`);
    expect(loaded(`/media/${KEY}?mw=abc`, 1920)).toBe(`/media/${KEY}-480.webp`);
  });
  it('pickVariantWidth je čista funkcija nad mw', () => {
    expect(pickVariantWidth(1080, 960)).toBe(960);
    expect(pickVariantWidth(640, 2560)).toBe(640);
    expect(pickVariantWidth(641, 2560)).toBe(960);
  });
});

describe('loader za portrete tima', () => {
  it('bira varijantu tačne veličine (najmanju ≥ tražene), uz ?v= verziju', () => {
    const src = '/images/team/ivan-aleksic-1.webp?v=2';
    expect(imageLoader({ src, width: 96 })).toBe('/images/team/ivan-aleksic-1-192.webp?v=2');
    expect(imageLoader({ src, width: 192 })).toBe('/images/team/ivan-aleksic-1-192.webp?v=2');
    expect(imageLoader({ src, width: 480 })).toBe('/images/team/ivan-aleksic-1-480.webp?v=2');
    expect(imageLoader({ src, width: 640 })).toBe('/images/team/ivan-aleksic-1-960.webp?v=2');
    expect(imageLoader({ src, width: 2560 })).toBe('/images/team/ivan-aleksic-1-960.webp?v=2');
  });
});

describe('loader za statičke fotografije', () => {
  it('vraća statičku putanju direktno (custom loader isključuje /_next/image, što je davalo 404)', () => {
    expect(imageLoader({ src: '/images/a.webp?v=3', width: 640, quality: 80 })).toBe('/images/a.webp?v=3&w=640');
    expect(imageLoader({ src: '/images/hero/horizontal3-2560.webp?v=2', width: 640 })).not.toContain('/_next/image');
  });
});
