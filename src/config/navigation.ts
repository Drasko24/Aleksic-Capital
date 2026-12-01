import { messages } from '@/i18n';

export const mainNavigation = [
  { href: '/', label: messages.nav.home },
  { href: '/prodaja', label: messages.nav.sale },
  { href: '/izdavanje', label: messages.nav.rent },
  { href: '/o-nama', label: messages.nav.about },
  { href: '/kontakt', label: messages.nav.contact },
] as const;

export function isActivePath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
