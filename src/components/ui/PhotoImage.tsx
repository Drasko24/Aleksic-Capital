import { getImageProps, type ImageProps } from 'next/image';

type PhotoImageProps = Omit<ImageProps, 'priority' | 'preload' | 'loader' | 'placeholder'> & {
  /** LCP image: loads eagerly with high fetch priority. Everything else stays lazy. */
  eager?: boolean;
  /** Tiny WebP data URL painted as the element's background until the photograph has loaded (and decoded) over it. */
  blurDataURL?: string;
};

/**
 * Real width of a variant file from its URL (`…-640.webp`), when the loader encodes it there.
 * The loader maps several requested widths to the same file (the largest variant caps it),
 * and next/image would label each of them with the *requested* width.
 */
const fileWidth = (url: string) => /-(\d+)\.webp(?:\?|$)/.exec(url)?.[1];

/** One `srcset` entry per file, labelled with the file's real width (no duplicate URLs). */
export function dedupeSrcSet(srcSet: string): string {
  const seen = new Map<string, string>();
  for (const entry of srcSet.split(/,\s+/)) {
    const [url, descriptor] = entry.trim().split(/\s+/);
    if (!url || !descriptor || seen.has(url)) continue;
    const real = fileWidth(url);
    seen.set(url, real ? `${real}w` : descriptor);
  }
  return [...seen].map(([url, d]) => `${url} ${d}`).join(', ');
}

/**
 * Listing photograph: next/image's `<img>` props with a de-duplicated, truthful `srcset`.
 * Server- and client-safe (no hooks); the caller owns the wrapper and its aspect ratio.
 */
export function PhotoImage({ eager = false, alt, blurDataURL, style, ...rest }: PhotoImageProps) {
  const { props } = getImageProps({
    ...rest,
    alt,
    ...(style && { style }),
    ...(eager && { loading: 'eager' as const, fetchPriority: 'high' as const }),
  });
  // The placeholder is a CSS background (style attribute: allowed by style-src-attr). A 16 px bitmap scaled up by the
  // browser's bilinear filter reads as a soft blur; the opaque photograph covers it once painted.
  const withBlur = blurDataURL ? { ...props.style, backgroundImage: `url("${blurDataURL}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : props.style;
  // eslint-disable-next-line @next/next/no-img-element -- props come from getImageProps (same output as next/image)
  return <img {...props} style={withBlur} alt={props.alt} srcSet={props.srcSet && dedupeSrcSet(props.srcSet)} />;
}
