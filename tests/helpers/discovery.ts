import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Otkrivanje svih ruta (src/app) i Server Actions (src) iz fajl-sistema; osnova testa „nova ruta bez nivoa obara test“.
export interface DiscoveredRoute {
  pattern: string;
  file: string;
  kind: 'page' | 'handler' | 'metadata';
  methods: string[];
}

const APP = 'src/app';
const METADATA: Record<string, string> = {
  'robots.ts': '/robots.txt',
  'sitemap.ts': '/sitemap.xml',
  'manifest.ts': '/manifest.webmanifest',
  'icon.svg': '/icon.svg',
  'icon.png': '/icon.png',
  'icon.ico': '/icon.ico',
  'favicon.ico': '/favicon.ico',
  'apple-icon.png': '/apple-icon.png',
};
const SPECIAL_UNKNOWN = /^(opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\.(tsx?|jsx?)$/;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

const urlOf = (dirRel: string) => {
  const segs = dirRel.split(path.sep).filter((s) => s && !/^\(.*\)$/.test(s));
  return '/' + segs.join('/');
};

export function discoverRoutes(): DiscoveredRoute[] {
  const out: DiscoveredRoute[] = [];
  for (const file of walk(APP)) {
    const rel = path.relative(APP, file);
    const dir = path.dirname(rel) === '.' ? '' : path.dirname(rel);
    const base = path.basename(file);
    if (/^page\.(tsx?|jsx?)$/.test(base)) out.push({ pattern: urlOf(dir), file, kind: 'page', methods: ['GET'] });
    else if (/^route\.(tsx?|jsx?)$/.test(base)) {
      const src = readFileSync(file, 'utf8');
      const methods = [...src.matchAll(/export\s+(?:async\s+function|const|function)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((m) => m[1]!);
      out.push({ pattern: urlOf(dir), file, kind: 'handler', methods });
    } else if (METADATA[base] && dir === '') out.push({ pattern: METADATA[base]!, file, kind: 'metadata', methods: ['GET'] });
    else if (SPECIAL_UNKNOWN.test(base)) out.push({ pattern: `?? ${rel}`, file, kind: 'metadata', methods: ['GET'] }); // nepoznata metadata ruta: mora u registar
  }
  return out;
}

export interface DiscoveredAction {
  key: string; // <fajl>#<export>
  file: string;
}

export function discoverActions(): DiscoveredAction[] {
  const out: DiscoveredAction[] = [];
  for (const file of walk('src')) {
    if (!/\.(tsx?|jsx?)$/.test(file)) continue;
    const src = readFileSync(file, 'utf8');
    if (!/['"]use server['"]/.test(src)) continue;
    const exports = [...src.matchAll(/export\s+(?:async\s+function|function|const|let)\s+([A-Za-z0-9_$]+)/g)].map((m) => m[1]!);
    const topLevel = /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*['"]use server['"]/.test(src);
    if (!topLevel || exports.length === 0) out.push({ key: `${file}#<inline-ili-bez-exporta>`, file });
    for (const name of exports) out.push({ key: `${file}#${name}`, file });
  }
  return out;
}
