// Destruktivni DB testovi smiju samo na namjensku lokalnu bazu. Svaki test fajl zove testUrls() prije prvog upita.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function parts(url: string) {
  const u = new URL(url);
  return { host: u.hostname, port: u.port || '5432', db: decodeURIComponent(u.pathname.replace(/^\//, '')) };
}

/** Zajednička provjera: lokalni host, očekivani sufiks imena i različitost od svih drugih konfigurisanih baza. */
function assertSafeDatabase(url: string | undefined, label: string, suffix: '_test' | '_e2e', others: (string | undefined)[]): string {
  if (!url) throw new Error(`${label} nije postavljen (vidi .env.example)`);
  const { host, db } = parts(url);
  if (!LOCAL_HOSTS.has(host)) throw new Error(`${label}: host "${host}" nije lokalan, testovi odbijeni`);
  if (!new RegExp(`^[a-z0-9_]+${suffix}$`).test(db)) throw new Error(`${label}: baza "${db}" ne završava na ${suffix}, testovi odbijeni`);
  const t = parts(url);
  for (const other of others) {
    if (!other) continue;
    const o = parts(other);
    if (o.host === t.host && o.port === t.port && o.db === t.db) {
      throw new Error(`${label}: ista baza kao druga konfigurisana baza (DATABASE_URL, MIGRATE_DATABASE_URL, TEST_* ili E2E_*), testovi odbijeni`);
    }
  }
  return url;
}

export function assertTestDatabase(url: string | undefined, label: string): string {
  return assertSafeDatabase(url, label, '_test', [process.env.DATABASE_URL, process.env.MIGRATE_DATABASE_URL]);
}

/** E2E baza: lokalna, ime završava na `_e2e`, a nije ni dev, ni migracijska, ni `_test` baza. */
export function assertE2eDatabase(url: string | undefined, label: string): string {
  return assertSafeDatabase(url, label, '_e2e', [process.env.DATABASE_URL, process.env.MIGRATE_DATABASE_URL, process.env.TEST_DATABASE_URL, process.env.TEST_MIGRATE_DATABASE_URL]);
}

export function testUrls() {
  return {
    app: assertTestDatabase(process.env.TEST_DATABASE_URL, 'TEST_DATABASE_URL'),
    owner: assertTestDatabase(process.env.TEST_MIGRATE_DATABASE_URL, 'TEST_MIGRATE_DATABASE_URL'),
  };
}

/** Isti server i port, druga baza (za provjeru izolacije). */
export function withDatabase(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

export const E2E_DB_NAME = 'aleksic_capital_e2e';

/**
 * URL-ovi e2e baze. `E2E_DATABASE_URL` / `E2E_MIGRATE_DATABASE_URL` ako su postavljeni, inače se izvode iz
 * `TEST_*` zamjenom imena baze (isti lokalni server). Guard se primjenjuje u oba slučaja.
 */
export function e2eUrls() {
  const pick = (explicit: string | undefined, testUrl: string | undefined) => explicit ?? (testUrl ? withDatabase(testUrl, E2E_DB_NAME) : undefined);
  return {
    app: assertE2eDatabase(pick(process.env.E2E_DATABASE_URL, process.env.TEST_DATABASE_URL), 'E2E_DATABASE_URL'),
    owner: assertE2eDatabase(pick(process.env.E2E_MIGRATE_DATABASE_URL, process.env.TEST_MIGRATE_DATABASE_URL), 'E2E_MIGRATE_DATABASE_URL'),
  };
}
