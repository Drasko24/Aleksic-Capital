// Faza 1: /media handler pozvan direktno (bez Next servera).
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/media/[...path]/route";
import { processImage } from "@/lib/server/images";
import { newStorageKey, saveVariants } from "@/lib/server/storage";

let dir: string;
let key: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "ac-media-"));
  process.env.UPLOADS_DIR = dir;
  key = newStorageKey("p1test-media");
  const src = await sharp({ create: { width: 1000, height: 600, channels: 3, background: "#789" } }).jpeg().toBuffer();
  await saveVariants(key, (await processImage(src)).variants);
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const get = (rel: string) => GET(new Request("http://x/media/" + rel), { params: Promise.resolve({ path: rel.split("/") }) });

describe("GET /media", () => {
  it("služi WebP sa immutable kešom i nosniff", async () => {
    const res = await get(`${key}-960.webp`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width).toBe(960);
  });

  it("varijanta iz skupa koja ne postoji (fotografija obrađena prije 640 px): najbliža veća, bez trajnog keša", async () => {
    // 1000 px izvornik ima 480, 640 i 960; brišemo 640 kao da je stara fotografija.
    await rm(path.join(dir, `${key}-640.webp`));
    const res = await get(`${key}-640.webp`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).not.toContain("immutable");
    expect((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width).toBe(960);
    // Iznad najveće postojeće: najbliža manja.
    const above = await get(`${key}-1440.webp`);
    expect(above.status).toBe(200);
    expect((await sharp(Buffer.from(await above.arrayBuffer())).metadata()).width).toBe(960);
    expect(above.headers.get("cache-control")).not.toContain("immutable");
  });

  it("404 za nepostojeće, pogrešan oblik i traversal", async () => {
    for (const rel of [`${key}-960.png`, "../../etc/passwd", "properties/a/b-480.webp", `${key}-99999.webp`]) {
      expect((await get(rel)).status).toBe(404);
    }
  });
});
