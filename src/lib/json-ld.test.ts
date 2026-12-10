import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from './json-ld';

describe('serializeJsonLd', () => {
  const payload = { name: 'a </script><script>window.__xss=1</script> & <!-- \u2028\u2029 >' };

  it('ne sadrži <, >, & niti U+2028/U+2029 u izlazu', () => {
    const out = serializeJsonLd(payload);
    expect(out).not.toMatch(/[<>&\u2028\u2029]/);
    expect(out).toContain('\\u003c/script\\u003e');
  });

  it('parsira se nazad u istu vrijednost', () => {
    expect(JSON.parse(serializeJsonLd(payload))).toEqual(payload);
  });
});
