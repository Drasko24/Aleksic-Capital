import { afterEach, describe, expect, it } from 'vitest';
import { assertTestDatabase, withDatabase } from './guard';

const saved = { a: process.env.DATABASE_URL, b: process.env.MIGRATE_DATABASE_URL };
afterEach(() => {
  process.env.DATABASE_URL = saved.a;
  process.env.MIGRATE_DATABASE_URL = saved.b;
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
