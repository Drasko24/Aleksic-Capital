import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIT_LABELS } from './audit-labels';

describe('audit nazivi', () => {
  it('svaki događaj iz tipa AuditAction ima čitljiv naziv (property.*, auth.*, user.*, invitation.*)', () => {
    const src = readFileSync('src/lib/server/audit.ts', 'utf8');
    const actions = [...src.matchAll(/'((?:auth|user|invitation|property)\.[a-z_.]+)'/g)].map((m) => m[1]!);
    expect(actions.length).toBeGreaterThan(20);
    for (const a of new Set(actions)) expect(AUDIT_LABELS[a], `nedostaje naziv za ${a}`).toBeTruthy();
  });
});
