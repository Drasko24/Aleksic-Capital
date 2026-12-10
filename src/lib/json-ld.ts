/**
 * Serijalizacija za <script type="application/ld+json"> (dangerouslySetInnerHTML).
 * `JSON.stringify` ne escapuje `</script>`, pa sadržaj iz baze (naslov, sažetak) bi mogao izaći iz bloka.
 * Zamjena `<`, `>`, `&`, U+2028 i U+2029 sa \uXXXX ostaje validan JSON iste vrijednosti.
 */
const ESCAPES: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => ESCAPES[c]!);
}
