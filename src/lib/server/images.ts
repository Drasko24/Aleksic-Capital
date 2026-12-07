import 'server-only';
import sharp, { type Metadata, type OutputInfo } from 'sharp';

// Pravila obrade iz docs/plans/backend-admin.md §7 i §15.B.
export const IMAGE_WIDTHS = [480, 960, 1440, 1920, 2560] as const;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 64_000_000; // ~64 MP; pokriva skoro 50 MP fotografije
export const MAX_QUEUE = 4;
const ALLOWED = new Set(['jpeg', 'png', 'webp']);
const WEBP_QUALITY = 80;

sharp.concurrency(1);
sharp.cache(false);

export type ImageErrorCode = 'too_large' | 'unsupported_format' | 'heic' | 'corrupt' | 'too_many_pixels';

export class ImageError extends Error {
  constructor(
    readonly code: ImageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ImageError';
  }
}

export class QueueFullError extends Error {
  constructor() {
    super('Obrada fotografija je zauzeta, pokušajte ponovo za nekoliko sekundi.');
    this.name = 'QueueFullError';
  }
}

export interface ImageVariant {
  width: number;
  height: number;
  data: Buffer;
}

export interface ProcessedImage {
  /** Dimenzije originala poslije rotacije prema EXIF orijentaciji. */
  width: number;
  height: number;
  variants: ImageVariant[];
}

/** HEIC/HEIF/AVIF su ISO-BMFF: "ftyp" na bajtu 4 i brend na bajtu 8. */
function isHeif(buf: Buffer): boolean {
  if (buf.length < 12 || buf.toString('latin1', 4, 8) !== 'ftyp') return false;
  return /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(buf.toString('latin1', 8, 12));
}

/**
 * Provjera i obrada: stvarni format iz sadržaja (ne iz imena/MIME-a), dekodiranje jednom
 * (rotate() → raw bez metapodataka, pa EXIF/GPS ne preživljava), jedan WebP po širini, bez upscale-a.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  if (input.length > MAX_FILE_BYTES) {
    throw new ImageError('too_large', 'Fotografija je veća od 15 MB.');
  }
  if (isHeif(input)) {
    throw new ImageError('heic', 'HEIC format nije podržan. Pošaljite JPEG, PNG ili WebP.');
  }

  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch (e) {
    if (/pixel limit/i.test(String((e as Error).message))) {
      throw new ImageError('too_many_pixels', 'Fotografija ima previše piksela.');
    }
    throw new ImageError('corrupt', 'Fajl nije valjana fotografija.');
  }
  if (!meta.format || !ALLOWED.has(meta.format)) {
    throw new ImageError('unsupported_format', 'Dozvoljeni formati su JPEG, PNG i WebP.');
  }

  let decoded: { data: Buffer; info: OutputInfo };
  try {
    decoded = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch (e) {
    if (/pixel limit/i.test(String((e as Error).message))) {
      throw new ImageError('too_many_pixels', 'Fotografija ima previše piksela.');
    }
    throw new ImageError('corrupt', 'Fajl nije valjana fotografija.');
  }

  const { width, height, channels } = decoded.info;
  const widths: number[] = IMAGE_WIDTHS.filter((w) => w <= width);
  if (widths.length === 0) widths.push(width); // manja od 480: samo izvorna širina

  const variants: ImageVariant[] = [];
  for (const w of widths) {
    const { data, info } = await sharp(decoded.data, { raw: { width, height, channels } })
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    variants.push({ width: info.width, height: info.height, data });
  }
  return { width, height, variants };
}

/** Najviše jedna istovremena obrada, ograničen red; pun red odmah odbija (HTTP 503 + Retry-After). */
export function createLimiter(maxQueue: number) {
  let running = false;
  const queue: Array<() => void> = [];
  return {
    get waiting() {
      return queue.length;
    },
    async run<T>(task: () => Promise<T>): Promise<T> {
      if (running) {
        if (queue.length >= maxQueue) throw new QueueFullError();
        await new Promise<void>((resolve) => queue.push(resolve));
      }
      running = true;
      try {
        return await task();
      } finally {
        const next = queue.shift();
        if (next) next(); // `running` ostaje true, red prelazi na sljedeći
        else running = false;
      }
    },
  };
}

const limiter = createLimiter(MAX_QUEUE);
export const processImageQueued = (input: Buffer) => limiter.run(() => processImage(input));
export const imageLimiter = limiter;
