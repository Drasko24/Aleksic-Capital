import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('./auth', () => ({ getAuth: vi.fn(), SESSION_MAX_AGE_SEC: 86400 }));
vi.mock('./auth-internal', () => ({ deleteSessionByToken: vi.fn() }));

const { canViewAudit, AUDIT_VIEWER_DEFAULT } = await import('./authz');

describe('canViewAudit: audit vidi samo jedan vlasnik', () => {
  it('podrazumijevana adresa (bez razlike u veličini slova), samo uz ulogu owner', () => {
    expect(canViewAudit({ role: 'owner', email: AUDIT_VIEWER_DEFAULT.toUpperCase() }, {})).toBe(true);
    expect(canViewAudit({ role: 'admin', email: AUDIT_VIEWER_DEFAULT }, {})).toBe(false);
  });
  it('drugi vlasnik ne vidi audit', () => {
    expect(canViewAudit({ role: 'owner', email: 'ivan@example.com' }, {})).toBe(false);
  });
  it('AUDIT_VIEWER_EMAIL zamjenjuje podrazumijevanu adresu', () => {
    const env = { AUDIT_VIEWER_EMAIL: ' Drugi@Example.com ' };
    expect(canViewAudit({ role: 'owner', email: 'drugi@example.com' }, env)).toBe(true);
    expect(canViewAudit({ role: 'owner', email: AUDIT_VIEWER_DEFAULT }, env)).toBe(false);
  });
});
