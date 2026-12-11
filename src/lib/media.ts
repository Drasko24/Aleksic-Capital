// Dijeljeno (server i browser): širine WebP varijanti i izbor varijante za next/image loader.
// Bez server-only uvoza, jer loader ide u klijentski bundle. Pravila obrade su u src/lib/server/images.ts.

/** Fiksne širine varijanti (plan §7). Varijante veće od izvorne širine ne postoje (bez upscale-a). */
export const IMAGE_WIDTHS = [480, 640, 960, 1440, 1920, 2560] as const;

/**
 * Širine varijanti koje postoje za izvornik date širine: sve iz IMAGE_WIDTHS ≤ izvorna;
 * izvornik uži od najmanje fiksne širine (480 px) dobija jednu varijantu, u svojoj širini.
 */
export function variantWidths(originalWidth: number): number[] {
  const widths: number[] = IMAGE_WIDTHS.filter((w) => w <= originalWidth);
  return widths.length > 0 ? widths : [originalWidth];
}

/** Najveća postojeća varijanta; zapisuje se u `src` kao `?mw=` da loader nikad ne traži nepostojeći fajl. */
export const maxVariantWidth = (originalWidth: number) => Math.max(...variantWidths(originalWidth));

export const mediaSrc = (storageKey: string, originalWidth: number) =>
  `/media/${storageKey}?mw=${maxVariantWidth(originalWidth)}`;

/**
 * Bira postojeću varijantu: najmanja postojeća širina ≥ tražene, a ako je tražena veća od svih, najveća postojeća.
 * `maxWidth` je najveća postojeća varijanta (`mw`). Ako je veća od najmanje fiksne širine, kandidati su
 * fiksne širine ≤ maxWidth; inače je jedina varijanta sama `maxWidth`.
 */
export function pickVariantWidth(requested: number, maxWidth: number): number {
  const candidates = variantWidths(maxWidth);
  return candidates.find((w) => w >= requested) ?? candidates[candidates.length - 1]!;
}

const MEDIA_PREFIX = '/media/';
const TEAM_PREFIX = '/images/team/';
/** Širine portreta tima u /public/images/team/<ime>-<w>.webp (scripts/optimize-team-images.mjs). */
export const TEAM_WIDTHS = [192, 480, 960] as const;

/** next/image loader (images.loaderFile). `/media/<key>?mw=<w>` → `/media/<key>-<w'>.webp`; ostalo (statične fotografije iz /public) se vraća direktno. */
export default function imageLoader({ src, width, quality }: { src: string; width: number; quality?: number }): string {
  if (src.startsWith(MEDIA_PREFIX)) {
    const [key = '', query = ''] = src.split('?');
    const mw = Number(new URLSearchParams(query).get('mw'));
    // Bez valjanog `mw` (ne bi smjelo nastati; mapper ga uvijek upisuje) koristi se najmanja fiksna širina, koja postoji za svaki izvornik ≥ 480 px.
    const w = Number.isInteger(mw) && mw > 0 ? pickVariantWidth(width, mw) : IMAGE_WIDTHS[0];
    return `${key}-${w}.webp`;
  }
  // Portreti tima: varijanta tačne veličine (najmanja ≥ tražene), a ne originalni fajl.
  if (src.startsWith(TEAM_PREFIX)) {
    const [file = '', query = ''] = src.split('?');
    const w = TEAM_WIDTHS.find((v) => v >= width) ?? TEAM_WIDTHS[TEAM_WIDTHS.length - 1];
    return `${file.replace(/\.webp$/, `-${w}.webp`)}${query ? `?${query}` : ''}`;
  }
  // Sa prilagođenim loaderom Next ne servira /_next/image (404), pa se statični fajlovi iz /public (već optimizovani,
  // `?v=` verzija) vraćaju direktno.
  // `w` ne mijenja odgovor; samo je potreban jer Next u dev-u upozorava na loader koji ne koristi širinu.
  void quality;
  return `${src}${src.includes('?') ? '&' : '?'}w=${width}`;
}
