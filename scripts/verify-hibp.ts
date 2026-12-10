// Odvojena provjera STVARNOG HIBP poziva (testovi koriste mokove). Šalje se samo prvih 5 znakova SHA-1 heša.
// Pokretanje: npm run verify:hibp   (traži internet)
import { checkHibp } from '../src/lib/server/password-policy';
import { randomBytes } from 'node:crypto';

async function main() {
  const known = await checkHibp('password');
  const fresh = await checkHibp(`Nova-${randomBytes(12).toString('hex')}-Zvijezda`);
  const timeout = await checkHibp('password', { timeoutMs: 1 });
  console.log('poznata kompromitovana ("password"):', JSON.stringify(known));
  console.log('nasumična lozinka:', JSON.stringify(fresh));
  console.log('timeout 1 ms (zatvoreno):', JSON.stringify(timeout));
  const ok = !known.ok && known.code === 'pwned' && fresh.ok && !timeout.ok && timeout.code === 'hibp_unavailable';
  console.log(ok ? 'HIBP STVARNI POZIV: OK' : 'HIBP STVARNI POZIV: NEUSPJEH');
  process.exitCode = ok ? 0 : 1;
}

void main();
