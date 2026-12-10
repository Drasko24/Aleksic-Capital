import 'server-only';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';

// Audit log (plan §5): događaj, akter i entitet; detalji su samo bezbjedne primitivne vrijednosti.
// Lozinke, tokeni, kolačići, tajne i emailovi NE ulaze: ključevi se odbacuju po imenu, a stringovi koji liče na
// email ili dugi token po vrijednosti. Čitanje loga i čišćenje su van ac_app uloge (samo INSERT).
type Db = PostgresJsDatabase<typeof schema>;
/** Prihvata i transakcioni klijent: audit zapis ide u istu transakciju kao mutacija. */
type Writer = Pick<Db, 'insert'>;

export type AuditAction =
  | 'auth.login.succeeded'
  | 'auth.login.failed'
  | 'auth.login.repeated_failures'
  | 'auth.logout'
  | 'auth.password.changed'
  | 'auth.password.reset'
  | 'auth.sessions.revoked'
  | 'auth.password.reset_requested'
  | 'user.created'
  | 'user.role_changed'
  | 'user.renamed'
  | 'invitation.created'
  | 'invitation.resent'
  | 'invitation.revoked'
  | 'invitation.accepted'
  | 'invitation.send_failed'
  | 'user.deactivated'
  | 'user.activated'
  | 'user.deleted'
  | 'property.created'
  | 'property.updated'
  | 'property.published'
  | 'property.archived'
  | 'property.availability_changed'
  | 'property.featured_changed'
  | 'property.deleted'
  | 'property.photo_added'
  | 'property.photo_deleted'
  | 'property.photos_reordered'
  | 'property.cover_changed'
  | 'property.photo_files_cleanup_failed'
  | 'property.cache_invalidation_failed'
  | 'property.imported';

const SENSITIVE_KEY = /pass|pwd|token|secret|cookie|authorization|email|hash|otp|code|session[-_]?id/i;
const EMAIL_VALUE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const TOKEN_VALUE = /^[A-Za-z0-9_\-+/=.]{32,}$/;

export function sanitizeDetails(details: Record<string, unknown> | undefined): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(details ?? {})) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (value === null || typeof value === 'number' || typeof value === 'boolean') out[key] = value;
    else if (typeof value === 'string') {
      if (EMAIL_VALUE.test(value) || TOKEN_VALUE.test(value)) continue;
      out[key] = value.slice(0, 200);
    }
  }
  return out;
}

export interface AuditEvent {
  action: AuditAction;
  actorId?: string | null;
  entity?: string;
  entityId?: string;
  details?: Record<string, unknown>;
}

export async function audit(db: Writer, event: AuditEvent): Promise<void> {
  await db.insert(schema.auditLog).values({
    action: event.action,
    actorId: event.actorId ?? null,
    entity: event.entity ?? null,
    entityId: event.entityId ?? null,
    details: sanitizeDetails(event.details),
  });
}
