import 'server-only';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { IMAGE_WIDTHS, variantWidths } from '@/lib/media';

export { IMAGE_WIDTHS };

// Pravila obrade iz docs/plans/backend-admin.md §7 i §15.B.
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 50_000_000; // 50 MP po originalu (sharp odbija sve iznad)
export const MAX_QUEUE_WAIT_MS = 45_000;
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
  /** Sićušni WebP (~16 px) kao data URL: blur placeholder dok se fotografija učitava. */
  blurDataUrl: string;
}

export const BLUR_WIDTH = 16;

/** Sićušna verzija fotografije (16 px široka WebP, base64 data URL). Ulaz: bilo koja valjana slika (original ili postojeća varijanta). */
export async function makeBlurDataUrl(input: Buffer | { data: Buffer; raw: { width: number; height: number; channels: 1 | 2 | 3 | 4 } }): Promise<string> {
  const img = Buffer.isBuffer(input) ? sharp(input) : sharp(input.data, { raw: input.raw });
  const out = await img.resize({ width: BLUR_WIDTH, withoutEnlargement: true }).webp({ quality: 40 }).toBuffer();
  return `data:image/webp;base64,${out.toString('base64')}`;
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
  const widths = variantWidths(width); // uži od 480 px: jedna varijanta u izvornoj širini

  const variants: ImageVariant[] = [];
  for (const w of widths) {
    const { data, info } = await sharp(decoded.data, { raw: { width, height, channels } })
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    variants.push({ width: info.width, height: info.height, data });
  }
  const blurDataUrl = await makeBlurDataUrl({ data: decoded.data, raw: { width, height, channels } });
  return { width, height, variants, blurDataUrl };
}

/**
 * Najviše jedna istovremena obrada, ograničen red; pun red (ili predugo čekanje) odmah odbija
 * (HTTP 503 + Retry-After). `acquire` se zove PRIJE čitanja tijela zahtjeva, pa čekaoci ne drže bufere u memoriji.
 */
export function createLimiter(maxQueue: number, maxWaitMs = MAX_QUEUE_WAIT_MS) {
  let running = false;
  const queue: Array<{ resolve: () => void; timer: NodeJS.Timeout }> = [];
  const release = () => {
    const next = queue.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resolve(); // `running` ostaje true, red prelazi na sljedeći
    } else running = false;
  };
  return {
    get waiting() {
      return queue.length;
    },
    get busy() {
      return running;
    },
    /** Vraća funkciju za oslobađanje slota (idempotentna). */
    async acquire(): Promise<() => void> {
      if (running) {
        if (queue.length >= maxQueue) throw new QueueFullError();
        await new Promise<void>((resolve, reject) => {
          const entry = {
            resolve,
            timer: setTimeout(() => {
              const i = queue.indexOf(entry);
              if (i >= 0) queue.splice(i, 1);
              reject(new QueueFullError());
            }, maxWaitMs),
          };
          entry.timer.unref?.();
          queue.push(entry);
        });
      }
      running = true;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        release();
      };
    },
    async run<T>(task: () => Promise<T>): Promise<T> {
      const free = await this.acquire();
      try {
        return await task();
      } finally {
        free();
      }
    },
  };
}

const limiter = createLimiter(MAX_QUEUE);
export const processImageQueued = (input: Buffer) => limiter.run(() => processImage(input));
export const imageLimiter = limiter;
