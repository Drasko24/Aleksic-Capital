import 'server-only';
import { agency } from '@/config/agency';
import { demoNoticeVisible } from '@/lib/properties/demo-notice';
import { getPublishedIndex } from './cached-repository';

/** Baner „demonstracijski primjeri“: samo dok postoji objavljen demo oglas (i dok je flag u konfiguraciji uključen). */
export async function showDemoNotice(): Promise<boolean> {
  if (!agency.demoMode) return false;
  return demoNoticeVisible(agency.demoMode, await getPublishedIndex());
}
