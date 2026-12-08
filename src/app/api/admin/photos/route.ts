import { adminRoute } from '@/lib/server/authz';

// Upload fotografija stiže u fazi 6. Do tada ruta samo postoji, zaštićena (admin + Origin) i bez ikakve obrade.
// Ne smije biti u matcheru proxy.ts (proxy bi buffer-ovao tijelo, plan §15).
export const dynamic = 'force-dynamic';

export const POST = adminRoute(() => Response.json({ error: 'not_implemented' }, { status: 501 }));
