'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '../lib/auth.ts';

export async function loginAction(formData: FormData) {
  let ok = true;
  try {
    await auth.api.signInEmail({
      body: { email: String(formData.get('email') ?? ''), password: String(formData.get('password') ?? '') },
      headers: await headers(),
    });
  } catch {
    ok = false;
  }
  redirect(ok ? '/' : '/?error=1');
}

export async function logoutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect('/');
}
