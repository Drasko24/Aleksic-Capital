/**
 * Homepage hero photograph — single source of truth.
 *
 * Switch the photograph pair by changing `activeHeroVariant` (1–4).
 * Nothing else needs to change: the hero component, header and CSS read from here.
 *
 * - `desktop` is used in landscape viewports (desktops, laptops, landscape tablets/phones).
 * - `mobile` is used in portrait viewports (phones, portrait tablets).
 * - `position` is the CSS object-position (focal point) used when the photo is
 *   cropped to fill the viewport: '50% 50%' = centre, '100% 50%' = keep right edge, etc.
 * - Image files and dimensions come from `npm run images:hero`
 *   (originals in docs/assets/raw/, never modified).
 */

export type HeroVariantId = 1 | 2 | 3 | 4;

export const activeHeroVariant: HeroVariantId = 4;

export interface HeroPhoto {
  /** Base name of the optimized files in public/images/hero/ (from docs/assets/raw/). */
  image: string;
  /** CSS object-position for this photo. */
  position: string;
}

export interface HeroVariant {
  desktop: HeroPhoto;
  mobile: HeroPhoto;
  /** Night-theme counterpart of the same property (cross-faded in over the day photo).
   *  Omit when no night photograph exists: the day photograph is then used in both themes. */
  night?: { desktop: HeroPhoto; mobile: HeroPhoto };
  /** Alternative text describing the photograph (shared by both orientations). */
  alt: string;
}

export const heroVariants: Record<HeroVariantId, HeroVariant> = {
  1: {
    // Focal point left of centre: keeps the white fascia (top right of the photo) out from
    // behind the white contact action and menu icon on 16:9 / 16:10 desktop screens.
    desktop: { image: 'horizontal1', position: '8% 50%' },
    mobile: { image: 'vertical1', position: '50% 50%' },
    alt: 'Savremena stambena zgrada sa staklenim balkonima iznad vrta s palmama i pogledom na more',
  },
  2: {
    desktop: { image: 'horizontal2', position: '50% 50%' },
    mobile: { image: 'vertical2', position: '50% 50%' },
    alt: 'Savremena kuća sa natkrivenom terasom i travnjakom uz obalu, s pogledom na zaliv',
  },
  3: {
    desktop: { image: 'horizontal3', position: '50% 50%' },
    mobile: { image: 'vertical3', position: '50% 50%' },
    alt: 'Savremena porodična kuća od drveta, stakla i kamena okružena uređenim vrtom',
  },
  4: {
    desktop: { image: 'day-horizontal', position: '50% 50%' },
    mobile: { image: 'day-vertical', position: '50% 50%' },
    // Same villa as the day photos (day-horizontal, day-vertical), at night (docs/assets/raw/night1.png, night-vertical.png).
    night: {
      desktop: { image: 'pokusaj2222', position: '50% 50%' },
      mobile: { image: 'night-vert', position: '50% 50%' },
    },
    alt: 'Savremena prizemna vila sa staklenim fasadama i bazenom okruženim palmama za zalaska sunca',
  },
};
