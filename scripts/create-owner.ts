// `--reset-password`: izlaz u nuždi kad je reset mejl blokiran limitom (nova lozinka, brisanje svih sesija, audit).
// Kreira prvog (ili dodatnog) owner-a. SAMO iz interaktivnog terminala (TTY): lozinka se unosi bez ehoa i nikad
// ne ide u argumente, env ni log. Pokretanje: npm run auth:create-owner
// Koristi isti put kao pozivnica (createCredentialUser: politika lozinki + HIBP, atomično, rollback).
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

async function ask(question: string, hidden: boolean): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const w = (rl as unknown as { _writeToOutput: (s: string) => void });
      w._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(question);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('Odbijeno: create-owner traži interaktivni terminal (TTY). Lozinka se ne prima kroz pipe, argumente ni env.');
    process.exitCode = 2;
    return;
  }
  if (existsSync('.env') && !process.env.DATABASE_URL) process.loadEnvFile('.env');
  const { createCredentialUser, CreateUserError } = await import('../src/lib/server/auth-internal');
  const { closeDb } = await import('../src/lib/server/db');
  try {
    if (process.argv.includes('--reset-password')) {
      const { resetPasswordByEmail } = await import('../src/lib/server/auth-internal');
      const target = (await ask('Email naloga: ', false)).trim();
      const pw = await ask('Nova lozinka (min. 10 znakova): ', true);
      const again2 = await ask('Ponovite lozinku: ', true);
      if (pw !== again2) throw new CreateUserError('password', 'Lozinke se ne poklapaju.');
      const r = await resetPasswordByEmail(target, pw);
      if (!r.ok) throw new CreateUserError('password', r.message);
      console.log(`Lozinka postavljena, sve sesije naloga obrisane (id ${r.userId}).`);
      return;
    }
    const email = (await ask('Email: ', false)).trim();
    const name = (await ask('Ime i prezime: ', false)).trim();
    const password = await ask('Lozinka (min. 10 znakova): ', true);
    const again = await ask('Ponovite lozinku: ', true);
    if (password !== again) throw new CreateUserError('password', 'Lozinke se ne poklapaju.');
    const user = await createCredentialUser({ email, name, role: 'owner', password });
    console.log(`Owner kreiran (id ${user.id}).`);
  } catch (e) {
    console.error('Nije uspjelo:', e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
