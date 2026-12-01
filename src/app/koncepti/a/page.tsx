import type { Metadata } from 'next';
import { Figtree, Fraunces } from 'next/font/google';
import { ConceptA } from '@/concepts/a/ConceptA';
import { ConceptSwitcher } from '@/concepts/shared/ConceptSwitcher';
import { getConceptData } from '@/concepts/shared/data';

const display = Fraunces({
  subsets: ['latin', 'latin-ext'],
  style: ['normal', 'italic'],
  axes: ['SOFT', 'opsz'],
  display: 'swap',
  variable: '--font-a-display',
});
const sans = Figtree({ subsets: ['latin', 'latin-ext'], display: 'swap', variable: '--font-a-sans' });

export const metadata: Metadata = { title: 'Koncept A — Rezidencijalni editorijal', robots: { index: false } };

export default async function ConceptAPage() {
  const data = await getConceptData();
  return (
    <div className={`${display.variable} ${sans.variable}`}>
      <ConceptA data={data} />
      <ConceptSwitcher current="/koncepti/a" />
    </div>
  );
}
