// Produkcioni SMTP (Brevo smtp-relay.brevo.com:587): STARTTLS je OBAVEZAN (`requireTLS`) uz provjeru certifikata.
// Poslužitelj bez STARTTLS-a ne smije dobiti ni lozinku ni poruku (nema degradacije na čist tekst).
import net from 'node:net';
import nodemailer from 'nodemailer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const { smtpTransportOptions } = await import('@/lib/server/mail');

const prod = { NODE_ENV: 'production', SMTP_HOST: 'smtp-relay.brevo.com', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_USER: 'u', SMTP_PASS: 'p' };

describe('smtpTransportOptions', () => {
  it('produkcija, 587, SMTP_SECURE=false: requireTLS i provjera certifikata', () => {
    const o = smtpTransportOptions(prod);
    expect(o).toMatchObject({ host: 'smtp-relay.brevo.com', port: 587, secure: false, requireTLS: true });
    expect(o.tls).toMatchObject({ rejectUnauthorized: true, minVersion: 'TLSv1.2', servername: 'smtp-relay.brevo.com' });
  });
  it('implicitni TLS (SMTP_SECURE=true) provjerava certifikat i ne traži STARTTLS', () => {
    const o = smtpTransportOptions({ ...prod, SMTP_PORT: '465', SMTP_SECURE: 'true' });
    expect(o).toMatchObject({ secure: true });
    expect(o).not.toHaveProperty('requireTLS');
    expect(o.tls?.rejectUnauthorized).toBe(true);
  });
  it('dev (Mailpit, bez TLS-a) i izričiti lokalni test ne traže TLS', () => {
    expect(smtpTransportOptions({ SMTP_HOST: 'localhost', SMTP_PORT: '1026' })).not.toHaveProperty('requireTLS');
    expect(smtpTransportOptions({ ...prod, SMTP_HOST: 'localhost', BETTER_AUTH_URL: 'http://localhost:3000', AC_ALLOW_LOCAL_SMTP: '1' })).not.toHaveProperty('requireTLS');
  });
  it('AC_ALLOW_LOCAL_SMTP uz javnu domenu NE gasi requireTLS', () => {
    expect(smtpTransportOptions({ ...prod, BETTER_AUTH_URL: 'https://aleksiccapital.me', AC_ALLOW_LOCAL_SMTP: '1' })).toMatchObject({ requireTLS: true });
  });
});

describe('poslužitelj bez STARTTLS-a', () => {
  const seen: string[] = [];
  let server: net.Server;
  let port = 0;
  beforeAll(async () => {
    server = net.createServer((s) => {
      s.on('error', () => {});
      s.write('220 plain.test ESMTP\r\n');
      s.on('data', (d) => {
        for (const line of d.toString().split('\r\n').filter(Boolean)) {
          seen.push(line.split(' ')[0]!.toUpperCase());
          if (/^EHLO/i.test(line)) s.write('250-plain.test\r\n250 AUTH PLAIN\r\n'); // bez 250 STARTTLS
          else if (/^QUIT/i.test(line)) s.end('221 bye\r\n');
          else s.write('250 ok\r\n');
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as net.AddressInfo).port;
  });
  afterAll(() => void server.close());

  it('produkcijske opcije odbijaju slanje, a AUTH i MAIL se nikad ne pošalju', async () => {
    const opts = { ...smtpTransportOptions({ ...prod, SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port) }) };
    const t = nodemailer.createTransport(opts);
    await expect(t.sendMail({ from: 'a@x.test', to: 'b@x.test', subject: 's', text: 't' })).rejects.toThrow();
    expect(seen).toContain('EHLO');
    expect(seen).not.toContain('AUTH');
    expect(seen).not.toContain('MAIL');
  });
});
