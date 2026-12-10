// Spike obrasca za upload: samostalna autentifikacija, autorizacija, Origin provjera i validacija u Route Handler-u.
import sharp, { type Metadata } from "sharp";
import { auth, baseURL } from "./auth.ts";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PIXELS = 50_000_000;
const WIDTHS = [480, 960, 1440, 1920, 2560];
const MASTER_QUALITY = 90;
const VARIANT_QUALITY = 80;
const ALLOWED = new Set(["jpeg", "png", "webp"]);
const HEIC_BRANDS = new Set([
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

const json = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const isHeic = (b: Buffer) =>
  b.length > 12 &&
  b.toString("latin1", 4, 8) === "ftyp" &&
  HEIC_BRANDS.has(b.toString("latin1", 8, 12));

export async function handleUpload(req: Request) {
  const t0 = performance.now();
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return json(401, { error: "Prijavi se." });
  if (
    !["owner", "admin"].includes((session.user as { role?: string }).role ?? "")
  )
    return json(403, { error: "Nemaš pristup." });
  const origin = req.headers.get("origin");
  if (!origin || origin !== new URL(baseURL).origin)
    return json(403, { error: "Neispravan origin." });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json(400, {
      error: "Zahtjev nije ispravan ili je tijelo skraćeno.",
    });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return json(400, { error: "Nedostaje fajl." });
  if (file.size > MAX_BYTES)
    return json(413, { error: "Slika je veća od 15 MB." });

  const input = Buffer.from(await file.arrayBuffer());
  if (isHeic(input))
    return json(415, {
      error: "HEIC nije podržan. Izaberi JPEG, PNG ili WebP.",
    });

  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch (e) {
    const msg = String((e as Error).message);
    if (/pixel limit/i.test(msg))
      return json(413, { error: "Dimenzije slike su prevelike." });
    return json(415, { error: "Fajl nije slika." });
  }
  if (!meta.format || !ALLOWED.has(meta.format))
    return json(415, { error: "Dozvoljeni formati: JPEG, PNG, WebP." });

  // Orijentacija 5–8 zamjenjuje širinu i visinu.
  const swap = (meta.orientation ?? 1) >= 5;
  const width = swap ? meta.height! : meta.width!;
  const widths = WIDTHS.filter((w) => w <= width);
  if (!widths.length) widths.push(width);

  // Svaka varijanta se pravi direktno iz originala (jedno kodiranje, bez međukoraka koji bi pokvario kvalitet).
  const variants = [];
  for (const w of widths) {
    const quality =
      w === widths[widths.length - 1] ? MASTER_QUALITY : VARIANT_QUALITY;
    const out = await sharp(input, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    const m = await sharp(out).metadata();
    variants.push({
      w,
      quality,
      bytes: out.length,
      format: m.format,
      outWidth: m.width,
      outHeight: m.height,
      exif: Boolean(m.exif),
      orientation: m.orientation ?? null,
    });
  }

  return json(200, {
    input: {
      bytes: input.length,
      format: meta.format,
      width: meta.width,
      height: meta.height,
      orientation: meta.orientation ?? null,
      exif: Boolean(meta.exif),
    },
    variants,
    viaProxy: req.headers.get("x-spike-proxy") === "1",
    ms: Math.round(performance.now() - t0),
    rssMB: Math.round(process.memoryUsage().rss / 1048576),
  });
}
