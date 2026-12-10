// Ulaz za upload fotografija PRIJE čitanja tijela (nalaz 4): ograničava istovremene konekcije po korisniku i globalno,
// kao i zbir deklarisanih bajtova koji se trenutno primaju ili čekaju Sharp obradu. Zaglavljena konekcija tako ne drži
// jedini slot za obradu (slot se uzima tek kad je tijelo cijelo primljeno), a ni memorija ne raste preko budžeta.
export const UPLOAD_MAX_PER_USER = 2;
export const UPLOAD_MAX_GLOBAL = 6;
export const UPLOAD_MAX_PENDING_BYTES = 64 * 1024 * 1024;

export type GateRefusal = 'user_limit' | 'global_limit' | 'bytes_limit';

export function createUploadGate(opts: { perUser: number; global: number; maxBytes: number } = { perUser: UPLOAD_MAX_PER_USER, global: UPLOAD_MAX_GLOBAL, maxBytes: UPLOAD_MAX_PENDING_BYTES }) {
  const perUser = new Map<string, number>();
  let total = 0;
  let bytes = 0;
  return {
    get active() {
      return total;
    },
    get pendingBytes() {
      return bytes;
    },
    activeFor: (userId: string) => perUser.get(userId) ?? 0,
    /** Vraća `release` (idempotentan) ili razlog odbijanja. Pozivalac MORA zvati release u `finally`. */
    enter(userId: string, declaredBytes: number): { release: () => void } | { refused: GateRefusal } {
      if ((perUser.get(userId) ?? 0) >= opts.perUser) return { refused: 'user_limit' };
      if (total >= opts.global) return { refused: 'global_limit' };
      if (bytes + declaredBytes > opts.maxBytes) return { refused: 'bytes_limit' };
      perUser.set(userId, (perUser.get(userId) ?? 0) + 1);
      total += 1;
      bytes += declaredBytes;
      let done = false;
      return {
        release: () => {
          if (done) return;
          done = true;
          const n = (perUser.get(userId) ?? 1) - 1;
          if (n <= 0) perUser.delete(userId);
          else perUser.set(userId, n);
          total -= 1;
          bytes -= declaredBytes;
        },
      };
    },
  };
}

const g = globalThis as typeof globalThis & { __acUploadGate?: ReturnType<typeof createUploadGate> };
export const uploadGate = (g.__acUploadGate ??= createUploadGate());
