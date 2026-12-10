import type { Metadata, Viewport } from 'next';
import { Instrument_Serif, Manrope } from 'next/font/google';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { agency, siteUrl } from '@/config/agency';
import { isIndexable } from '@/config/indexing';
import { htmlLang, messages } from '@/i18n';
import { THEME_INIT_SCRIPT } from '@/lib/theme/theme';
import '@/styles/globals.css';

// next/font downloads the files at build time and serves them locally (no runtime Google requests).
const instrumentSerif = Instrument_Serif({
  subsets: ['latin', 'latin-ext'],
  weight: '400',
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-instrument-serif',
});

const manrope = Manrope({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-manrope',
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${agency.name} — prodaja i izdavanje stanova u Crnoj Gori`,
    template: `%s | ${agency.name}`,
  },
  description:
    'Stanovi na prodaju i za izdavanje u Crnoj Gori: Podgorica, Budva, Tivat i Bar. Pregledajte ponudu, sačuvajte oglase i pošaljite upit.',
  openGraph: {
    type: 'website',
    locale: 'sr_ME',
    siteName: agency.name,
  },
  // Podrazumijevano noindex; indeksiranje samo uz SITE_INDEXABLE=true (config/indexing.ts).
  robots: isIndexable() ? undefined : { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#f8f6f2',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={htmlLang} className={`${instrumentSerif.variable} ${manrope.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <a href="#sadrzaj" className="skip-link">
          {messages.nav.skipToContent}
        </a>
        <SiteHeader />
        <main id="sadrzaj" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
