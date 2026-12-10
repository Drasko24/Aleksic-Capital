import { fileURLToPath } from 'node:url';

// Spike je zasebna Next aplikacija unutar repoa; node_modules je u korijenu repoa.
export default {
  poweredByHeader: false,
  turbopack: { root: fileURLToPath(new URL('../..', import.meta.url)) },
};
