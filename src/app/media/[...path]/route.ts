import { IMAGE_WIDTHS } from '@/lib/server/images';
import { parseVariantPath, readVariant } from '@/lib/server/storage';

// Javno posluživanje WebP varijanti iz UPLOADS_DIR. Prihvata samo <key>-<w>.webp sa poznatom širinom;
// ključevi sadrže UUID, pa se putanje ne mogu pogoditi. Ključ ne sadrži ništa osim ID-a nekretnine.
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const parsed = parseVariantPath(path.join('/'));
  // Širina mora biti iz IMAGE_WIDTHS ili izvorna (manja slika); ostalo ide kroz provjeru postojanja fajla.
  if (!parsed || parsed.width < 1 || (parsed.width > Math.max(...IMAGE_WIDTHS))) {
    return new Response('Not found', { status: 404 });
  }
  const data = await readVariant(parsed.key, parsed.width);
  if (!data) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
