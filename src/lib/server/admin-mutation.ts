import 'server-only';
import type { FieldErrors } from '@/lib/admin/property-input';
import { audit } from './audit';
import { updatePropertyCache } from './cache-tags';
import type { Db, MutationResult } from './admin-properties';

// Završetak mutacije (plan §8): DB commit se desio PRIJE ovog koda (admin-properties.ts), pa se keš ističe tek sada.
// Neuspjela invalidacija ne poništava sačuvanu izmjenu (baza je izvor istine); korisnik dobija upozorenje, a događaj
// se bilježi u audit. Ponovno čuvanje oglasa ponovo poziva invalidaciju.
export interface ActionState {
  ok: boolean;
  message?: string;
  warning?: string;
  errors?: FieldErrors;
  id?: string;
}

export const CACHE_WARNING = 'Izmjena je sačuvana, ali javni prikaz još nije osvježen. Sačuvajte oglas ponovo ili pokušajte za nekoliko trenutaka.';

export async function finalizeMutation(
  result: MutationResult,
  ctx: { db: Db; actorId: string; successMessage: string },
  invalidate: (slugs: string[]) => void = updatePropertyCache,
): Promise<ActionState> {
  if (!result.ok) return { ok: false, message: result.message, errors: result.errors };
  try {
    invalidate(result.slugs);
  } catch (e) {
    console.error('Invalidacija keša nije uspjela:', e instanceof Error ? e.message : String(e));
    await audit(ctx.db, { action: 'property.cache_invalidation_failed', actorId: ctx.actorId, entity: 'property', entityId: result.id }).catch(() => {});
    return { ok: true, id: result.id, message: ctx.successMessage, warning: CACHE_WARNING };
  }
  return { ok: true, id: result.id, message: ctx.successMessage };
}
