// Ugovor infra/docs/site-contract.md i odluke iz zadatka nad deploy/compose.yml i deploy/caddy/Caddyfile.
// Pokretanje: node --test tests/deploy/compose-contract.test.mjs   (traži `docker compose`; ne pokreće kontejnere)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const tmp = mkdtempSync(path.join(tmpdir(), 'ac-contract-'));
writeFileSync(path.join(tmp, 'image.env'), 'IMAGE_TAG=0123456789abcdef0123456789abcdef01234567\n');
writeFileSync(path.join(tmp, '.env'), 'SENTINEL=1\n');
const cfg = JSON.parse(
  execFileSync('docker', ['compose', '-p', 'ac-contract', '--project-directory', tmp, '-f', 'deploy/compose.yml', '--env-file', path.join(tmp, 'image.env'), '--profile', 'migrate', '--profile', 'import', 'config', '--format', 'json'], { encoding: 'utf8' }),
);
const raw = readFileSync('deploy/compose.yml', 'utf8');
const caddy = readFileSync('deploy/caddy/Caddyfile', 'utf8');
const svc = cfg.services;
const names = ['db', 'migrate', 'app', 'web', 'import'];

test('servisi', () => assert.deepEqual(Object.keys(svc).sort(), [...names].sort()));

test('bez ports, container_name, privileged, network_mode, pull_policy, Docker socketa', () => {
  for (const n of names) {
    const s = svc[n];
    assert.equal(s.ports, undefined, `${n}: ports`);
    assert.equal(s.container_name, undefined, `${n}: container_name`);
    assert.ok(!s.privileged, `${n}: privileged`);
    assert.equal(s.network_mode, undefined, `${n}: network_mode`);
    assert.equal(s.pull_policy, undefined, `${n}: pull_policy`);
    for (const v of s.volumes ?? []) assert.ok(!String(v.source).includes('docker.sock'), `${n}: docker.sock`);
  }
  assert.ok(!/docker\.sock/.test(raw.replace(/^\s*#.*$/gm, '')));
});

test('restart unless-stopped, hardening, logovi', () => {
  for (const n of names) {
    const s = svc[n];
    assert.equal(s.restart, 'unless-stopped', `${n}: restart`);
    assert.ok(s.security_opt.includes('no-new-privileges:true'), `${n}: no-new-privileges`);
    assert.deepEqual(s.cap_drop, ['ALL'], `${n}: cap_drop`);
    assert.equal(s.read_only, true, `${n}: read_only`);
  }
});

test('tmpfs: svaki unos je apsolutna putanja (zarez u flow-listi razdvaja opcije)', () => {
  for (const n of names) for (const t of svc[n].tmpfs ?? []) assert.match(String(t), /^\//, `${n}: ${t}`);
  assert.deepEqual(svc.import.tmpfs, ['/tmp:size=256m,uid=1000,gid=1000']);
});

test('image app-a, migrate i import je isti; jedina interpolacija je IMAGE_TAG', () => {
  const image = 'ghcr.io/drasko24/aleksic-capital:0123456789abcdef0123456789abcdef01234567';
  for (const n of ['app', 'migrate', 'import']) assert.equal(svc[n].image, image);
  const vars = [...raw.replace(/^\s*#.*$/gm, '').matchAll(/\$\{([A-Z_]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(vars)], ['IMAGE_TAG']);
  assert.match(raw, /\$\{IMAGE_TAG:\?/);
});

test('db: pinovan image, bootstrap korisnik ac, baza, limiti, bez izlaza na internet', () => {
  const db = svc.db;
  assert.match(db.image, /^postgres:17\.11-alpine@sha256:[0-9a-f]{64}$/);
  assert.equal(db.environment.POSTGRES_USER, 'ac');
  assert.equal(db.environment.POSTGRES_DB, 'aleksic_capital');
  assert.deepEqual(db.command, ['postgres', '-c', 'shared_buffers=128MB', '-c', 'max_connections=30']);
  assert.equal(Number(db.mem_limit), 512 * 1024 * 1024);
  assert.deepEqual(Object.keys(db.networks), ['internal']);
  assert.ok(db.volumes.some((v) => v.type === 'volume' && v.source === 'pgdata'));
  assert.ok(db.volumes.some((v) => v.target === '/docker-entrypoint-initdb.d/10-roles.sh' && v.read_only));
  assert.ok(db.healthcheck);
});

test('app: healthcheck /health, tmpfs, limiti, mreže, tajne koje ne treba su prazne', () => {
  const app = svc.app;
  assert.ok(app.healthcheck.test.join(' ').includes('/health'));
  assert.ok(app.tmpfs.some((t) => t.startsWith('/tmp')));
  assert.ok(app.tmpfs.some((t) => t.startsWith('/app/.next/cache') && /size=/.test(t)));
  assert.equal(app.cpus, 2);
  assert.equal(Number(app.mem_limit), 1536 * 1024 * 1024);
  assert.deepEqual(Object.keys(app.networks).sort(), ['egress', 'internal']);
  for (const k of ['POSTGRES_PASSWORD', 'AC_OWNER_PASSWORD', 'AC_APP_PASSWORD', 'MIGRATE_DATABASE_URL']) assert.equal(app.environment[k], '', k);
  assert.equal(svc.migrate.environment.DATABASE_URL, '');
  assert.equal(svc.migrate.environment.BETTER_AUTH_SECRET, '');
  assert.deepEqual(svc.migrate.profiles, ['migrate']);
  assert.deepEqual(svc.migrate.command, ['node', 'scripts/migrate.mjs']);
});

test('uploads: bind dugom sintaksom, create_host_path false; web ga čita samo za čitanje', () => {
  for (const n of ['app', 'import']) {
    const v = svc[n].volumes.find((x) => x.target === '/app/uploads');
    assert.equal(v.type, 'bind');
    assert.equal(v.source, '/data/sites/aleksic-capital/uploads');
    assert.equal(v.bind?.create_host_path ?? false, false);
    assert.ok(!v.read_only);
  }
  const w = svc.web.volumes.find((x) => x.target === '/srv/uploads');
  assert.equal(w.source, '/data/sites/aleksic-capital/uploads');
  assert.equal(w.read_only, true);
  assert.equal(w.bind?.create_host_path ?? false, false);
  const imp = svc.import.volumes.find((x) => x.target === '/import');
  assert.equal(imp.source, '/data/sites/aleksic-capital/import');
  assert.equal(imp.read_only, true);
  assert.equal(imp.bind?.create_host_path ?? false, false);
  // `docker compose config` (po verziji) izostavlja false, pa se izričitost provjerava i u izvornom fajlu:
  // app, web, import/uploads i import/import; i nijedan YAML anchor za uploads.
  assert.equal((raw.replace(/^\s*#.*$/gm, '').match(/create_host_path: false/g) ?? []).length, 4);
  assert.ok(!/create_host_path: true/.test(raw));
  assert.ok(!/\*uploads|&uploads/.test(raw));
  assert.deepEqual(svc.import.profiles, ['import']);
  assert.deepEqual(svc.import.entrypoint, ['node', 'scripts/import-stanovi.mjs']);
});

test('web: Caddy pinovan, edge + internal sa 172.30.2.10, alias, bez ports', () => {
  const web = svc.web;
  assert.match(web.image, /^caddy:2\.11\.9-alpine@sha256:[0-9a-f]{64}$/);
  assert.equal(web.networks.internal.ipv4_address, '172.30.2.10');
  assert.deepEqual(web.networks.edge.aliases, ['aleksic-capital-web']);
  assert.ok(web.volumes.some((v) => v.target === '/etc/ac-bundle' && v.source.endsWith('/bundle') && v.read_only));
});

test('mreže: podmreže iz site-contract.md, internal je internal, edge je external', () => {
  assert.equal(cfg.networks.internal.internal, true);
  assert.equal(cfg.networks.internal.ipam.config[0].subnet, '172.30.2.0/25');
  assert.equal(cfg.networks.egress.ipam.config[0].subnet, '172.30.2.128/25');
  assert.ok(!cfg.networks.egress.internal);
  assert.equal(cfg.networks.edge.external, true);
  assert.equal(cfg.networks.edge.name, 'edge');
});

test('Caddyfile sajta: trusted_proxies, :80, limiti tijela, TRACE, /media', () => {
  assert.match(caddy, /trusted_proxies static 172\.30\.0\.10\/32/);
  assert.match(caddy, /client_ip_headers X-Forwarded-For/);
  assert.match(caddy, /^:80 \{/m);
  assert.match(caddy, /auto_https off/);
  assert.match(caddy, /@trace method TRACE[\s\S]*respond 405/);
  assert.match(caddy, /max_size 16MB/);
  assert.match(caddy, /max_size 1MB/);
  assert.match(caddy, /immutable/);
  assert.match(caddy, /root \* \/srv\/uploads/);
  assert.match(caddy, /reverse_proxy app:3000/);
  assert.ok(!/\bbrowse\b/.test(caddy.replace(/^\s*#.*$/gm, '')), 'bez listanja foldera');
});
