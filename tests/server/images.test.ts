// Faza 1: pipeline za fotografije i storage direktno (bez HTTP-a). Probni fajlovi idu u privremeni UPLOADS_DIR.
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { variantWidths } from "@/lib/media";
import { createLimiter, ImageError, type ImageVariant, MAX_FILE_BYTES, processImage, QueueFullError } from "@/lib/server/images";
import { deleteVariants, newStorageKey, parseVariantPath, readVariant, saveVariants } from "@/lib/server/storage";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "ac-uploads-"));
  process.env.UPLOADS_DIR = dir;
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const noise = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 90, g: 120, b: 160 } } });
const jpeg = (w: number, h: number) => noise(w, h).jpeg({ quality: 85 }).toBuffer();

async function reject(input: Buffer): Promise<string> {
  try {
    await processImage(input);
    return "OK";
  } catch (e) {
    return e instanceof ImageError ? e.code : String(e);
  }
}

describe("processImage", () => {
  it("JPEG 3000x2000 daje 480–2560 WebP varijante bez upscale-a, srazmjerne visine", async () => {
    const r = await processImage(await jpeg(3000, 2000));
    expect([r.width, r.height]).toEqual([3000, 2000]);
    expect(r.variants.map((v) => v.width)).toEqual([480, 640, 960, 1440, 1920, 2560]);
    for (const v of r.variants) {
      const m = await sharp(v.data).metadata();
      expect(m.format).toBe("webp");
      expect(m.width).toBe(v.width);
      expect(m.height).toBe(Math.round((v.width * 2000) / 3000));
    }
  });

  it("manja slika ne dobija veće varijante; ispod 480 ostaje izvorna širina", async () => {
    expect((await processImage(await jpeg(1000, 700))).variants.map((v) => v.width)).toEqual([480, 640, 960]);
    expect((await processImage(await jpeg(300, 200))).variants.map((v) => v.width)).toEqual([300]);
  });

  it("granični slučajevi širine: obrada daje tačno variantWidths(izvorna) (jedinstven izvor za loader)", async () => {
    for (const w of [100, 479, 480, 481, 959, 960, 1200]) {
      const r = await processImage(await jpeg(w, Math.max(1, Math.round(w / 2))));
      expect(r.variants.map((v) => v.width), String(w)).toEqual(variantWidths(w));
    }
  });

  it("PNG i WebP ulaz su dozvoljeni", async () => {
    expect((await processImage(await noise(600, 400).png().toBuffer())).variants.length).toBe(1);
    expect((await processImage(await noise(600, 400).webp().toBuffer())).variants.length).toBe(1);
  });

  it("EXIF orijentacija se primjenjuje, a EXIF/GPS ne preživljava", async () => {
    const src = await noise(800, 400)
      .jpeg()
      .withExif({ IFD0: { Copyright: "p1test-secret" } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(src).metadata()).orientation).toBe(6);
    const r = await processImage(src);
    expect([r.width, r.height]).toEqual([400, 800]); // rotirano
    for (const v of r.variants) {
      const m = await sharp(v.data).metadata();
      expect(m.exif).toBeUndefined();
      expect(m.orientation).toBeUndefined();
      expect(v.data.includes(Buffer.from("p1test-secret"))).toBe(false);
    }
  });

  it("odbija: preveliki fajl, pogrešan format, korumpiran fajl, HEIC", async () => {
    expect(await reject(Buffer.alloc(MAX_FILE_BYTES + 1))).toBe("too_large");
    expect(await reject(await noise(100, 100).gif().toBuffer())).toBe("unsupported_format");
    expect(await reject(Buffer.from("ovo nije slika"))).toBe("corrupt");
    const jpg = await jpeg(500, 500);
    expect(await reject(jpg.subarray(0, Math.floor(jpg.length / 3)))).toBe("corrupt");
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(32)]);
    expect(await reject(heic)).toBe("heic");
  });

  it("odbija sliku preko limita piksela", async () => {
    const big = await noise(8200, 8200).png({ compressionLevel: 9 }).toBuffer(); // ~67 MP
    expect(big.length).toBeLessThan(MAX_FILE_BYTES);
    expect(await reject(big)).toBe("too_many_pixels");
  }, 60_000);
});

describe("storage", () => {
  it("upis, čitanje i brisanje varijanti", async () => {
    const key = newStorageKey("p1test-prop");
    const r = await processImage(await jpeg(1200, 800));
    const widths = await saveVariants(key, r.variants);
    expect(widths).toEqual([480, 640, 960]);
    expect((await readVariant(key, 480))?.length).toBeGreaterThan(0);
    await deleteVariants(key, widths);
    expect(await readVariant(key, 480)).toBeNull();
  });

  it("rollback: neuspio upis ne ostavlja fajlove", async () => {
    const key = newStorageKey("p1test-rollback");
    const r = await processImage(await jpeg(1200, 800));
    // druga varijanta dobija nevaljanu širinu (0) → varijanta-putanja pada na assertKey/zapisu poslije prve
    const [first, second] = r.variants as [ImageVariant, ImageVariant];
    const bad = [first, { ...second, data: null as unknown as Buffer }];
    await expect(saveVariants(key, bad)).rejects.toThrow();
    const left = await readdir(path.join(dir, path.dirname(key))).catch(() => []);
    expect(left.filter((f) => f.startsWith(path.basename(key)))).toEqual([]);
    expect(await readVariant(key, 480)).toBeNull();
  });

  it("traversal i neispravni ključevi se odbijaju", async () => {
    for (const rel of [
      "../../etc/passwd",
      "properties/x/../../../secret-480.webp",
      "properties/x/00000000-0000-4000-8000-000000000001-480.png",
      "/etc/passwd",
      "properties/x/%2e%2e/y-480.webp",
    ]) {
      expect(parseVariantPath(rel)).toBeNull();
    }
    expect(parseVariantPath("properties/abc/00000000-0000-4000-8000-000000000001-960.webp")).toEqual({
      key: "properties/abc/00000000-0000-4000-8000-000000000001",
      width: 960,
    });
    await expect(readVariant("properties/../../x", 480)).rejects.toThrow();
    await expect(saveVariants("../../evil", [{ width: 480, height: 1, data: Buffer.from("x") }])).rejects.toThrow();
    await expect(stat(path.join(dir, "..", "evil-480.webp"))).rejects.toThrow();
  });
});

describe("createLimiter", () => {
  it("jedna istovremena obrada, ograničen red, pun red odbija", async () => {
    const lim = createLimiter(2);
    let active = 0;
    let peak = 0;
    const gate: Array<() => void> = [];
    const task = () =>
      new Promise<void>((resolve) => {
        active++;
        peak = Math.max(peak, active);
        gate.push(() => {
          active--;
          resolve();
        });
      });
    const p1 = lim.run(task);
    const p2 = lim.run(task);
    const p3 = lim.run(task);
    await expect(lim.run(task)).rejects.toBeInstanceOf(QueueFullError);
    while (gate.length < 1) await new Promise((r) => setTimeout(r, 5));
    for (let i = 0; i < 3; i++) {
      while (gate.length <= i) await new Promise((r) => setTimeout(r, 5));
      gate[i]?.();
    }
    await Promise.all([p1, p2, p3]);
    expect(peak).toBe(1);
    expect(lim.waiting).toBe(0);
    await expect(lim.run(async () => "ok")).resolves.toBe("ok"); // oporavak poslije punog reda
  });
});
