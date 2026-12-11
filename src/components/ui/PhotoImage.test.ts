import { describe, expect, it } from 'vitest';
import { dedupeSrcSet } from './PhotoImage';

describe('dedupeSrcSet', () => {
  it('ostavlja jednu stavku po fajlu, sa stvarnom širinom fajla', () => {
    const srcSet = [480, 640, 960, 1440, 1920, 2560].map((w) => `/media/k-${w <= 960 ? w : 960}.webp ${w}w`).join(', ');
    expect(dedupeSrcSet(srcSet)).toBe('/media/k-480.webp 480w, /media/k-640.webp 640w, /media/k-960.webp 960w');
  });
  it('ispravlja oznaku kad je tražena širina manja od fajla', () => {
    expect(dedupeSrcSet('/media/k-480.webp 192w, /media/k-480.webp 480w, /media/k-640.webp 640w')).toBe('/media/k-480.webp 480w, /media/k-640.webp 640w');
  });
  it('ostale URL-ove ne dira', () => {
    expect(dedupeSrcSet('/images/a.webp?v=2&w=480 480w, /images/a.webp?v=2&w=640 640w')).toBe('/images/a.webp?v=2&w=480 480w, /images/a.webp?v=2&w=640 640w');
  });
});
