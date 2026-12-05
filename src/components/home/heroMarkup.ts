import { HERO_PORTRAIT_QUERY, type HeroPictureData } from '@/data/images/hero';

const esc = (value: string | number) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Markup of one hero <picture> (portrait viewports: vertical photo, landscape: horizontal
 * photo; AVIF → WebP fallback chosen natively by the browser). A string, because the hero
 * inserts it from a pre-paint script or from the client once the other theme is warmed up.
 */
export function heroPictureHtml(data: HeroPictureData, opts: { alt: string; className: string; priority: boolean }) {
  const portrait = `media="${esc(HERO_PORTRAIT_QUERY)}" sizes="${esc(data.portraitSizes)}" width="${data.portraitWidth}" height="${data.portraitHeight}"`;
  return (
    `<picture>` +
    `<source ${portrait} type="image/avif" srcset="${esc(data.portraitAvif)}">` +
    `<source ${portrait} type="image/webp" srcset="${esc(data.portraitWebp)}">` +
    `<source type="image/avif" srcset="${esc(data.landscapeAvif)}" sizes="${esc(data.landscapeSizes)}">` +
    `<img class="${esc(opts.className)}" src="${esc(data.fallbackSrc)}" srcset="${esc(data.landscapeWebp)}" sizes="${esc(data.landscapeSizes)}" ` +
    `width="${data.landscapeWidth}" height="${data.landscapeHeight}" alt="${esc(opts.alt)}" ` +
    `fetchpriority="${opts.priority ? 'high' : 'low'}" loading="eager" decoding="async">` +
    `</picture>`
  );
}
