// Faza 1 / §15.B: mjerenje RSS-a obrade na 12 MP i ~48 MP. Rezultat se ispisuje; granica je grub čuvar od regresije.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processImage } from "@/lib/server/images";

async function fixture(w: number, h: number): Promise<Buffer> {
  const noise = Buffer.alloc(w * h * 3);
  for (let i = 0; i < noise.length; i += 97) noise[i] = (i * 31) & 255; // blagi šum da JPEG nije trivijalan
  return sharp(noise, { raw: { width: w, height: h, channels: 3 } }).blur(2).jpeg({ quality: 70 }).toBuffer();
}

async function measure(label: string, input: Buffer) {
  global.gc?.();
  const before = process.memoryUsage().rss;
  let peak = before;
  const t = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 10);
  const start = Date.now();
  const r = await processImage(input);
  clearInterval(t);
  peak = Math.max(peak, process.memoryUsage().rss);
  const mb = (n: number) => Math.round(n / 1048576);
  console.log(`MEM ${label}: file ${mb(input.length)} MB, ${r.width}x${r.height}, RSS before ${mb(before)} MB, peak ${mb(peak)} MB (+${mb(peak - before)}), ${Date.now() - start} ms`);
  return peak - before;
}

describe("memorija obrade", () => {
  it("12 MP", async () => {
    expect(await measure("12MP", await fixture(4000, 3000))).toBeLessThan(600 * 1048576);
  }, 60_000);
  it("~48 MP", async () => {
    expect(await measure("48MP", await fixture(8000, 6000))).toBeLessThan(1200 * 1048576);
  }, 120_000);
});
