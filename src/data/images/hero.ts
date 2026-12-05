import { activeHeroVariant, heroVariants, type HeroPhoto } from '@/config/hero';
import { versioned } from '@/config/assets';
import manifest from './hero-manifest.json';

/**
 * Resolves the active hero pair (src/config/hero.ts) into responsive sources
 * built by scripts/optimize-hero-images.mjs (data in hero-manifest.json).
 */

type ManifestEntry = { width: number; height: number; color: string; widths: number[] };
const entries = manifest as Record<string, ManifestEntry>;

export const HERO_FORMATS = ['avif', 'webp'] as const;
export type HeroFormat = (typeof HERO_FORMATS)[number];

/** Viewports that receive the vertical photograph. Shared by <source media> and CSS. */
export const HERO_PORTRAIT_QUERY = '(orientation: portrait)';

export interface ResolvedHeroPhoto {
  width: number;
  height: number;
  color: string;
  position: string;
  /** Rendered CSS width for `sizes`: a cover-fitted photo is scaled to the viewport
   *  height whenever the viewport is relatively taller than the photo. */
  sizes: string;
  srcSet: (format: HeroFormat) => string;
  fallbackSrc: string;
}

/** Responsive sources for any optimized photograph in public/images/hero/. */
export function resolve(photo: HeroPhoto): ResolvedHeroPhoto {
  const entry = entries[photo.image];
  if (!entry) throw new Error(`Hero image "${photo.image}" is missing — run \`npm run images:hero\`.`);
  const ratio = entry.width / entry.height;
  const vhPerVw = Math.ceil(ratio * 100);
  return {
    width: entry.width,
    height: entry.height,
    color: entry.color,
    position: photo.position,
    sizes: `(min-aspect-ratio: ${entry.width}/${entry.height}) 100vw, ${vhPerVw}vh`,
    srcSet: (format) => entry.widths.map((w) => `${versioned(`/images/hero/${photo.image}-${w}.${format}`)} ${w}w`).join(', '),
    fallbackSrc: versioned(`/images/hero/${photo.image}-${entry.widths.find((w) => w >= 1920) ?? entry.widths.at(-1)}.webp`),
  };
}

export function getActiveHero() {
  const variant = heroVariants[activeHeroVariant];
  return {
    alt: variant.alt,
    desktop: resolve(variant.desktop),
    mobile: resolve(variant.mobile),
    night: variant.night && { desktop: resolve(variant.night.desktop), mobile: resolve(variant.night.mobile) },
  };
}

/** Plain, serializable description of one <picture> (safe to pass to client components). */
export interface HeroPictureData {
  portraitAvif: string;
  portraitWebp: string;
  portraitSizes: string;
  portraitWidth: number;
  portraitHeight: number;
  landscapeAvif: string;
  landscapeWebp: string;
  landscapeSizes: string;
  landscapeWidth: number;
  landscapeHeight: number;
  fallbackSrc: string;
}

export function toPictureData(desktop: ResolvedHeroPhoto, mobile: ResolvedHeroPhoto): HeroPictureData {
  return {
    portraitAvif: mobile.srcSet('avif'),
    portraitWebp: mobile.srcSet('webp'),
    portraitSizes: mobile.sizes,
    portraitWidth: mobile.width,
    portraitHeight: mobile.height,
    landscapeAvif: desktop.srcSet('avif'),
    landscapeWebp: desktop.srcSet('webp'),
    landscapeSizes: desktop.sizes,
    landscapeWidth: desktop.width,
    landscapeHeight: desktop.height,
    fallbackSrc: desktop.fallbackSrc,
  };
}
