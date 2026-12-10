// Poziv PRAVE Server Action preko HTTP-a na `next start` (isti protokol kao klijent): ID iz server-reference-manifest.json,
// argumenti kodirani React `encodeReply`. Testovi tako ne trebaju nikakvu test-helper rutu.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { encodeReply } = require('next/dist/compiled/react-server-dom-turbopack/client.node') as { encodeReply: (v: unknown[]) => Promise<string | FormData> };

export function actionId(dist: string, file: string, name: string): string {
  const manifest = JSON.parse(readFileSync(`${dist}/server/server-reference-manifest.json`, 'utf8')) as { node: Record<string, { exportedName: string; filename: string }> };
  const hit = Object.entries(manifest.node).find(([, v]) => v.exportedName === name && v.filename === file);
  if (!hit) throw new Error(`Server Action ${file}#${name} nije u manifestu (${dist})`);
  return hit[0];
}

export interface ActionResponse<T = unknown> {
  status: number;
  /** Povratna vrijednost Actiona (null ako je redirect ili greška). */
  value: T | null;
  /** `x-action-redirect` kad je Action pozvao `redirect()`. */
  redirect: string | null;
  text: string;
}

export interface CallOptions {
  base: string;
  dist: string;
  cookie?: string;
  /** Origin zaglavlje; podrazumijevano `base`. `null` = bez zaglavlja. */
  origin?: string | null;
  extraHeaders?: Record<string, string>;
  /** Stranica na koju se šalje POST (mora u workers listu Actiona). */
  route?: string;
}

export interface BuiltRequest {
  path: string;
  headers: Record<string, string>;
  /** Serijalizovano tijelo (string ili multipart); `contentType` je postavljen u `headers`. */
  body: Buffer;
}

/** Gradi Server Action zahtjev (zaglavlja + tijelo) bez slanja, da ga test pošalje bilo kojim transportom (npr. https kroz Caddy). */
export async function buildActionRequest(file: string, name: string, args: unknown[], o: CallOptions): Promise<BuiltRequest> {
  const encoded = await encodeReply(args);
  const wrapped = new Response(encoded); // serijalizuje FormData u multipart sa granicom
  const body = Buffer.from(await wrapped.arrayBuffer());
  const headers: Record<string, string> = {
    accept: 'text/x-component',
    'next-action': actionId(o.dist, file, name),
    'content-type': wrapped.headers.get('content-type') ?? 'text/plain;charset=UTF-8',
    ...(o.cookie ? { cookie: o.cookie } : {}),
    ...(o.origin === null ? {} : { origin: o.origin ?? o.base }),
    ...o.extraHeaders,
  };
  return { path: o.route ?? '/admin/nekretnine/nova', headers, body };
}

export function parseActionResponse<T>(status: number, text: string, redirect: string | null): ActionResponse<T> {
  const line = text.split('\n').find((l) => l.startsWith('1:'));
  let value: T | null = null;
  if (line) {
    try {
      value = JSON.parse(line.slice(2)) as T;
    } catch {}
  }
  return { status, value, redirect, text };
}

export async function callAction<T = unknown>(file: string, name: string, args: unknown[], o: CallOptions): Promise<ActionResponse<T>> {
  const req = await buildActionRequest(file, name, args, o);
  const res = await fetch(o.base + req.path, { method: 'POST', headers: req.headers, body: new Uint8Array(req.body), redirect: 'manual' });
  return parseActionResponse<T>(res.status, await res.text(), res.headers.get('x-action-redirect'));
}

export const ACTIONS_FILE = 'src/app/admin/nekretnine/actions.ts';

/** FormData iz običnog objekta; nizovi postaju ponovljena polja (`amenities`). */
export function form(fields: Record<string, string | string[] | boolean | number | undefined>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === false) continue;
    if (Array.isArray(v)) for (const x of v) fd.append(k, x);
    else fd.set(k, v === true ? 'on' : String(v));
  }
  return fd;
}

/** Valjan unos za sve obavezna polja; `over` prepisuje ili dodaje. */
export const validFields = (over: Record<string, string | string[] | boolean | number | undefined> = {}) => ({
  title: 'Probni stan u Tivtu',
  summary: 'Probni sažetak oglasa za testove.',
  transaction: 'sale',
  kind: 'apartment',
  structure: 'two-bedroom',
  city: 'tivat',
  area: '54.5',
  price: '120000',
  description: 'Prvi pasus opisa.\n\nDrugi pasus opisa.',
  amenities: ['terrace', 'elevator'],
  ...over,
});
