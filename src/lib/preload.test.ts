import { afterEach, describe, expect, it, vi } from 'vitest';
import { canPreload } from './preload';

const withConnection = (connection: unknown) => vi.stubGlobal('navigator', { connection });

describe('canPreload', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('dozvoljava preventivno učitavanje bez Network Information API-ja i na brzoj mreži', () => {
    withConnection(undefined);
    expect(canPreload()).toBe(true);
    withConnection({ effectiveType: '4g', saveData: false });
    expect(canPreload()).toBe(true);
    withConnection({ effectiveType: '3g' });
    expect(canPreload()).toBe(true);
  });

  it('zabranjuje uz uštedu podataka i na 2g / slow-2g', () => {
    withConnection({ saveData: true, effectiveType: '4g' });
    expect(canPreload()).toBe(false);
    withConnection({ effectiveType: '2g' });
    expect(canPreload()).toBe(false);
    withConnection({ effectiveType: 'slow-2g' });
    expect(canPreload()).toBe(false);
  });
});
