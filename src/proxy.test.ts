import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe('proxy.ts matcher', () => {
  it('obuhvata admin stranice', () => {
    for (const u of ['/admin', '/admin/tim', '/admin/nekretnine/123']) expect(matches(u), u).toBe(true);
  });
  it('NE obuhvata upload rutu (proxy bi buffer-ovao tijelo, plan §15) ni /api/admin uopšte', () => {
    for (const u of ['/api/admin/photos', '/api/admin/photos?x=1', '/api/admin/photos/', '/api/admin/drugo']) expect(matches(u), u).toBe(false);
  });
  it('ne obuhvata javni sajt, medije ni Better Auth', () => {
    for (const u of ['/', '/prodaja', '/nekretnine/x', '/media/properties/a/b-480.webp', '/api/auth/sign-in/email', '/adminSs', '/_next/static/x.js']) {
      expect(matches(u), u).toBe(false);
    }
  });
  it('matcher je jedna uska lista (ne „sve osim“): nova ruta ne upada slučajno', () => {
    expect(config.matcher).toEqual(['/admin/:path*']);
  });
});

describe('proxy() je samo UX', () => {
  const req = (cookie?: string) => new NextRequest('http://localhost:3000/admin/tim', { headers: cookie ? { cookie } : {} });
  it('bez kolačića: 404 (rewrite), bez preusmjeravanja i bez otkrivanja putanje prijave', () => {
    const res = proxy(req());
    expect(res.status).toBe(404);
    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('x-middleware-rewrite') ?? '').not.toContain('adminSs');
  });
  it('sa kolačićem bilo kakve vrijednosti propušta (validacija je u stranici, ne ovdje)', () => {
    for (const c of ['ac.session_token=bilo-sta', '__Secure-ac.session_token=x']) {
      const res = proxy(req(c));
      expect(res.status).toBe(200);
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }
  });
  it('tuđi kolačić ne propušta', () => {
    expect(proxy(req('session_token=x; other=y')).status).toBe(404);
  });
});
