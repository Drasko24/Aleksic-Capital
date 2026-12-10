// Produkcijski build dostupan s telefona u istoj mreži: `next start` na 0.0.0.0. Za RUČNO TESTIRANJE (docs/handoff.md);
// dev:lan je samo za razvoj. Iste zaštite kao dev:lan: samo privatne IPv4 adrese, BETTER_AUTH_URL i trustedOrigins samo na
// localhost:<port> i http://<LAN_IP>:<port>. Origin provjere i pravila kolačića se NE slabe (http origin → kolačić bez Secure,
// kao u dev:lan; HTTPS se ne simulira). Traži postojeći build (`npm run build`). Nije produkcijski način rada.
//   LAN_IP=192.168.1.23 npm run start:lan        (LAN_IP može biti i u .env.local/.env; bez nje autodetekcija)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';

for (const f of ['.env.local', '.env']) {
  if (existsSync(f)) process.loadEnvFile(f); // ne prepisuje varijable koje su već u okruženju
}

const PRIVATE = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
function detect() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal && PRIVATE.test(a.address)) return a.address;
  return null;
}
const ip = process.env.LAN_IP?.trim() || detect();
if (!ip || !PRIVATE.test(ip)) {
  console.error('LAN_IP nije postavljen ili nije privatna IPv4 adresa (10.x, 172.16–31.x, 192.168.x). Primjer: LAN_IP=192.168.1.23 npm run start:lan');
  process.exit(1);
}
const port = process.env.PORT || '3000';
if (!/^\d{2,5}$/.test(port)) {
  console.error('Neispravan PORT.');
  process.exit(1);
}
if (!existsSync(`${process.env.NEXT_DIST_DIR || '.next'}/BUILD_ID`)) {
  console.error('Nema produkcijskog builda. Prvo pokrenite: npm run build');
  process.exit(1);
}
const url = `http://${ip}:${port}`;
console.log(`start:lan: otvorite ${url} na telefonu (ista Wi-Fi mreža). Ctrl+C za kraj.`);

const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '0.0.0.0', '-p', port], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    LAN_IP: ip,
    BETTER_AUTH_URL: url,
    BETTER_AUTH_TRUSTED_ORIGINS: `http://localhost:${port},${url}`,
    // Bez reverse proxyja nema pouzdanog X-Forwarded-For: rate limit ostaje na zajedničkom bucketu (kao u dev-u). Dozvoljeno
    // start-guardom SAMO uz localhost/privatni LAN BETTER_AUTH_URL. Lokalni SMTP (Mailpit) isto samo uz takav URL.
    AC_ALLOW_NO_TRUSTED_PROXIES: '1',
    AC_ALLOW_LOCAL_SMTP: '1',
    TRUSTED_PROXIES: '',
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
