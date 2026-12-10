'use server';

import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/server/auth';
import { headers } from 'next/headers';
import { adminAction } from '@/lib/server/authz';

export const signOutAction = adminAction(async () => {
  await getAuth().api.signOut({ headers: await headers() });
  redirect('/adminSs');
});
