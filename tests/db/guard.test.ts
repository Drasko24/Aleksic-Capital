import { afterEach, describe, expect, it } from 'vitest';
import { assertE2eDatabase, assertTestDatabase, e2eUrls, withDatabase } from './guard';

const KEYS = ['DATABASE_URL', 'MIGRATE_DATABASE_URL', 'TEST_DATABASE_URL', 'TEST_MIGRATE_DATABASE_URL', 'E2E_DATABASE_URL', 'E2E_MIGRATE_DATABASE_URL'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('test DB guard', () => {
  it('prihvata lokalnu *_test bazu', () => {
    expect(assertTestDatabase('postgres://u:p@localhost:5433/aleksic_capital_test', 'T')).toContain('_test');
    expect(assertTestDatabase('postgres://u:p@127.0.0.1:5433/x_test', 'T')).toContain('x_test');
  });
  it('odbija bazu bez sufiksa _test', () => {
    expect(() => assertTestDatabase('postgres://u:p@localhost:5433/aleksic_capital', 'T')).toThrow(/_test/);
    expect(() => assertTestDatabase('postgres://u:p@localhost:5433/test_data', 'T')).toThrow(/_test/);
  });
  it('odbija udaljeni host', () => {
    expect(() => assertTestDatabase('postgres://u:p@db.example.com:5432/x_test', 'T')).toThrow(/nije lokalan/);
    expect(() => assertTestDatabase('postgres://u:p@localhost.evil.com/x_test', 'T')).toThrow(/nije lokalan/);
  });
  it('odbija URL koji je isti kao dev baza', () => {
    process.env.DATABASE_URL = 'postgres://a:b@localhost:5433/same_test';
    expect(() => assertTestDatabase('postgres://u:p@localhost:5433/same_test', 'T')).toThrow(/ista baza/);
  });
  it('odbija prazan URL', () => {
    expect(() => assertTestDatabase(undefined, 'T')).toThrow(/nije postavljen/);
  });
  it('withDatabase mijenja samo ime baze', () => {
    expect(withDatabase('postgres://u:p@localhost:5433/a_test', 'postgres')).toBe('postgres://u:p@localhost:5433/postgres');
  });
});

describe('e2e DB guard', () => {
  it('prihvata lokalnu *_e2e bazu', () => {
    expect(assertE2eDatabase('postgres://u:p@localhost:5433/aleksic_capital_e2e', 'E')).toContain('_e2e');
  });
  it('odbija dev, test i produkcijska imena, i bazu bez sufiksa', () => {
    for (const db of ['aleksic_capital', 'aleksic_capital_test', 'aleksic_capital_prod', 'e2e', 'aleksic_capital_e2e_old']) {
      expect(() => assertE2eDatabase(`postgres://u:p@localhost:5433/${db}`, 'E'), db).toThrow(/_e2e/);
    }
  });
  it('odbija udaljeni host čak i uz ispravno ime', () => {
    expect(() => assertE2eDatabase('postgres://u:p@db.ovh.example:5432/aleksic_capital_e2e', 'E')).toThrow(/nije lokalan/);
    expect(() => assertE2eDatabase('postgres://u:p@localhost.evil.com/aleksic_capital_e2e', 'E')).toThrow(/nije lokalan/);
  });
  it('odbija bazu koja je ista kao DATABASE_URL, MIGRATE_DATABASE_URL ili TEST_*', () => {
    const url = 'postgres://u:p@localhost:5433/clash_e2e';
    for (const k of ['DATABASE_URL', 'MIGRATE_DATABASE_URL', 'TEST_DATABASE_URL', 'TEST_MIGRATE_DATABASE_URL'] as const) {
      process.env[k] = url;
      expect(() => assertE2eDatabase('postgres://x:y@localhost:5433/clash_e2e', 'E'), k).toThrow(/ista baza/);
      delete process.env[k];
    }
  });
  it('odbija prazan URL', () => {
    expect(() => assertE2eDatabase(undefined, 'E')).toThrow(/nije postavljen/);
    expect(() => assertE2eDatabase('', 'E')).toThrow(/nije postavljen/);
  });
  it('e2eUrls izvodi *_e2e iz TEST_* i odbija eksplicitni E2E_* koji pokazuje na dev', () => {
    process.env.TEST_DATABASE_URL = 'postgres://u:p@localhost:5433/aleksic_capital_test';
    process.env.TEST_MIGRATE_DATABASE_URL = 'postgres://o:p@localhost:5433/aleksic_capital_test';
    delete process.env.E2E_DATABASE_URL;
    delete process.env.E2E_MIGRATE_DATABASE_URL;
    expect(e2eUrls().app).toMatch(/\/aleksic_capital_e2e$/);
    expect(e2eUrls().owner).toMatch(/\/aleksic_capital_e2e$/);
    process.env.E2E_DATABASE_URL = 'postgres://u:p@localhost:5433/aleksic_capital';
    expect(() => e2eUrls()).toThrow(/_e2e/);
  });
});
