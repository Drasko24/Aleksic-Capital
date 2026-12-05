import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [390, 640, 768, 1024, 1280, 1440, 1920, 2560],
    imageSizes: [96, 160, 240, 320, 480],
    qualities: [70, 75, 80],
  },
  poweredByHeader: false,
  // Dev only: lets another device on the LAN load the dev server's JavaScript.
  allowedDevOrigins: ['192.168.100.7'],
};

export default nextConfig;
