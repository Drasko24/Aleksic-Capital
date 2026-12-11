import { getImageProps, type ImageProps } from 'next/image';

type PhotoImageProps = Omit<ImageProps, 'priority' | 'preload' | 'loader' | 'placeholder'> & {
  /** LCP image: loads eagerly with high fetch priority. Everything else stays lazy. */
  eager?: boolean;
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
export function PhotoImage({ eager = false, alt, ...rest }: PhotoImageProps) {
  const { props } = getImageProps({
    ...rest,
    alt,
    ...(eager && { loading: 'eager' as const, fetchPriority: 'high' as const }),
  });
  // eslint-disable-next-line @next/next/no-img-element -- props come from getImageProps (same output as next/image)
  return <img {...props} alt={props.alt} srcSet={props.srcSet && dedupeSrcSet(props.srcSet)} />;
}
