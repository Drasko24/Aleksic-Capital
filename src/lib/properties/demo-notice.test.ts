import { describe, expect, it } from 'vitest';
import { demoNoticeVisible } from './demo-notice';

const demo = { isDemo: true };
const real = { isDemo: false };

describe('baner „demonstracijski primjeri“', () => {
  it('flag uključen + objavljen demo oglas → vidljiv', () => expect(demoNoticeVisible(true, [real, demo])).toBe(true));
  it('flag uključen, ali nema objavljenih demo oglasa → skriven', () => {
    expect(demoNoticeVisible(true, [real, real])).toBe(false);
    expect(demoNoticeVisible(true, [])).toBe(false);
  });
  it('flag isključen → skriven čak i uz demo oglase', () => expect(demoNoticeVisible(false, [demo])).toBe(false));
  it('flag isključen i nema demo oglasa → skriven', () => expect(demoNoticeVisible(false, [real])).toBe(false));
});
