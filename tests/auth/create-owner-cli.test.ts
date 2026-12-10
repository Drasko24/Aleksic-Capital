// create-owner: bez TTY-a se odbija i ništa ne kreira, čak ni kad se lozinka pokuša poslati kroz stdin/env/argumente.
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { connect } from '../helpers/auth-env';

describe('create-owner CLI', () => {
  it('bez TTY-a: izlaz 2, poruka, nijedan korisnik', async () => {
    const env = connect();
    const before = (await env.owner`SELECT count(*)::int AS n FROM "user"`)[0]!.n;
    const r = spawnSync(process.execPath, ['--conditions=react-server', '--import', 'tsx', 'scripts/create-owner.ts', 'x@p4test.invalid', 'Lozinka-12345-x'], {
      input: 'x@p4test.invalid\nIme\nZlatna-Obala-7391-kvartal\nZlatna-Obala-7391-kvartal\n',
      env: { ...process.env, OWNER_PASSWORD: 'Zlatna-Obala-7391-kvartal' },
      encoding: 'utf8',
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/TTY/);
    expect(r.stdout + r.stderr).not.toContain('Zlatna-Obala');
    expect((await env.owner`SELECT count(*)::int AS n FROM "user"`)[0]!.n).toBe(before);
    await env.app.end();
    await env.owner.end();
  });
});
