// Lokalni dev server dostupan s telefona u istoj mreži (ručni iPhone test uploada). ISKLJUČIVO za lokalni razvoj:
// odbija NODE_ENV=production, prihvata samo privatne IPv4 adrese i ne dira produkcione postavke; Origin ostaje strogo
// provjeravan (dozvoljeni su samo localhost:<port> i http://<LAN_IP>:<port>), kolačić se ne slabi.
//   LAN_IP=192.168.1.23 npm run dev:lan        (LAN_IP se može dati i u .env.local; bez nje se pokušava autodetekcija)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';

if (process.env.NODE_ENV === 'production') {
  console.error('dev:lan je samo za lokalni razvoj (NODE_ENV=production nije dozvoljen).');
  process.exit(1);
}
for (const f of ['.env.local', '.env']) {
  if (existsSync(f) && !process.env.LAN_IP) process.loadEnvFile(f);
}

const PRIVATE = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
function detect() {
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal && PRIVATE.test(a.address)) return a.address;
  return null;
}
const ip = process.env.LAN_IP?.trim() || detect();
if (!ip || !PRIVATE.test(ip)) {
  console.error('LAN_IP nije postavljen ili nije privatna IPv4 adresa (10.x, 172.16–31.x, 192.168.x). Primjer: LAN_IP=192.168.1.23 npm run dev:lan');
  process.exit(1);
}
const port = process.env.PORT || '3000';
if (!/^\d{2,5}$/.test(port)) {
  console.error('Neispravan PORT.');
  process.exit(1);
}
const url = `http://${ip}:${port}`;
console.log(`dev:lan: otvorite ${url} na telefonu (ista Wi-Fi mreža). Ctrl+C za kraj.`);

const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '0.0.0.0', '-p', port], {
  stdio: 'inherit',
  env: {
    ...process.env,
    LAN_IP: ip,
    BETTER_AUTH_URL: url,
    BETTER_AUTH_TRUSTED_ORIGINS: `http://localhost:${port},${url}`,
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
