import { headers } from 'next/headers';
import { auth } from '../lib/auth.ts';
import { loginAction, logoutAction } from './actions.ts';

export default async function Page() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    return (
      <main>
        <p id="who">
          {session.user.email} / {(session.user as { role?: string }).role}
        </p>
        <form action={logoutAction}>
          <button id="logout">Odjava</button>
        </form>
      </main>
    );
  }
  return (
    <main>
      <form action={loginAction}>
        <input id="email" name="email" type="email" />
        <input id="password" name="password" type="password" />
        <button id="login">Prijava</button>
      </form>
    </main>
  );
}
