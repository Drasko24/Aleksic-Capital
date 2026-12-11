import type { NextConfig } from 'next';
import { IMAGE_VERSION } from './src/config/assets';
import { BASE_SECURITY_HEADERS, publicCsp } from './src/lib/security-headers';

const isProd = process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  // Testovi grade i služe iz svog direktorija (NEXT_DIST_DIR), da nikad ne dijele keš s dev serverom.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Docker image (Dockerfile) gradi samostalni server; obični build i `next start` u testovima ostaju kakvi jesu.
  ...(process.env.NEXT_OUTPUT_STANDALONE === '1' && { output: 'standalone' as const }),
  // Samo dev: `npm run dev:lan` (telefon u lokalnoj mreži) dozvoljava dev resurse sa LAN adrese. U produkciji se ne koristi.
  // Bez ovoga Next 16 blokira /_next/hmr i klijentske dev resurse za origin koji nije `localhost` (npr. 127.0.0.1), pa se
  // stranica ne hidrira i header ostaje statičan.
  ...(!isProd && { allowedDevOrigins: ['127.0.0.1', '192.168.100.7', ...(process.env.LAN_IP ? [process.env.LAN_IP] : [])] }),
  images: {
    // /media/<ključ>?mw=<w> → postojeća WebP varijanta; ostalo kroz Next optimizer (src/lib/media.ts).
    loader: 'custom',
    loaderFile: './src/lib/media.ts',
    formats: ['image/avif', 'image/webp'],
    // Widths match the stored variants (src/lib/media.ts), so srcset has no near-duplicate candidates.
    deviceSizes: [480, 640, 960, 1440, 1920, 2560],
    imageSizes: [96, 192],
    qualities: [70, 75, 80],
    // Production: optimized variants are cached for 30 days (default is 4 hours). Replaced
    // photographs are picked up by bumping IMAGE_VERSION (src/config/assets.ts).
    // Development keeps the default so edits show immediately.
    ...(isProd && { minimumCacheTTL: 60 * 60 * 24 * 30 }),
    // Local images carry ?v=<IMAGE_VERSION> (src/config/assets.ts).
    localPatterns: [{ pathname: '/images/**', search: `?v=${IMAGE_VERSION}` }],
  },
  async headers() {
    // Security zaglavlja za sve; CSP samo u produkciji (dev traži eval). /admin dobija CSP sa nonce-om iz proxy.ts, pa je izuzet ovdje.
    const security = [
      { source: '/:path*', headers: BASE_SECURITY_HEADERS },
      ...(isProd ? [{ source: '/((?!admin(?:/|$)).*)', headers: [{ key: 'Content-Security-Policy', value: publicCsp() }] }] : []),
    ];
    if (!isProd) return security;
    // Static photographs in /public: 30-day browser cache; URLs change with IMAGE_VERSION.
    return [
      ...security,
      {
        source: '/images/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }],
      },
    ];
  },
  poweredByHeader: false,
};

export default nextConfig;
