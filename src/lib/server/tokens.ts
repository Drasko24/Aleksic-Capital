import 'server-only';
import { createHash, randomBytes } from 'node:crypto';

// Tokeni pozivnica i reseta lozinke: 32 bajta iz CSPRNG-a (256 bita entropije), base64url (43 znaka). U bazi je samo
// SHA-256 (hex); sirovi token postoji samo u mejlu (u fragmentu linka) i u memoriji tokom slanja.
export const TOKEN_BYTES = 32;
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const generateToken = (): string => randomBytes(TOKEN_BYTES).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
export const isTokenShape = (value: unknown): value is string => typeof value === 'string' && TOKEN_PATTERN.test(value);
