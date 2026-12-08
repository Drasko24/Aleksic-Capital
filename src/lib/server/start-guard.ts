import 'server-only';
import { assertMailConfig } from './mail';

/** Pri startu servera: nevaljana konfiguracija mejla ZAUSTAVLJA proces (inače bi Next ostao živ i vraćao 500). */
export function runStartGuard(exit: (code: number) => never = (code) => process.exit(code)): void {
  try {
    assertMailConfig();
  } catch (e) {
    console.error(`Start odbijen: ${e instanceof Error ? e.message : 'nevaljana konfiguracija mejla'}`);
    exit(1);
  }
}
