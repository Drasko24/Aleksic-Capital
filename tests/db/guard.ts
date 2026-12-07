// Destruktivni DB testovi smiju samo na namjensku lokalnu bazu. Svaki test fajl zove testUrls() prije prvog upita.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function parts(url: string) {
  const u = new URL(url);
  return { host: u.hostname, port: u.port || '5432', db: decodeURIComponent(u.pathname.replace(/^\//, '')) };
}

export function assertTestDatabase(url: string | undefined, label: string): string {
  if (!url) throw new Error(`${label} nije postavljen (vidi .env.example)`);
  const { host, db } = parts(url);
  if (!LOCAL_HOSTS.has(host)) throw new Error(`${label}: host "${host}" nije lokalan, testovi odbijeni`);
  if (!/^[a-z0-9_]+_test$/.test(db)) throw new Error(`${label}: baza "${db}" ne završava na _test, testovi odbijeni`);
  for (const other of [process.env.DATABASE_URL, process.env.MIGRATE_DATABASE_URL]) {
    if (!other) continue;
    const o = parts(other);
    const t = parts(url);
    if (o.host === t.host && o.port === t.port && o.db === t.db) {
      throw new Error(`${label}: ista baza kao DATABASE_URL/MIGRATE_DATABASE_URL, testovi odbijeni`);
    }
  }
  return url;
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
