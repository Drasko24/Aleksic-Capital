import Link from 'next/link';
import { AgencyIntro } from '@/components/home/AgencyIntro';
import { ContactSection } from '@/components/home/ContactSection';
import { Hero } from '@/components/home/Hero';
import { OwnersSection } from '@/components/home/OwnersSection';
import { SearchStrip } from '@/components/home/SearchStrip';
import { PropertyGrid } from '@/components/property/PropertyGrid';
import { textLinkClass } from '@/components/ui/button';
import { Icon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { showDemoNotice } from '@/data/demo-notice';
import { propertyRepository } from '@/data/repository';
import styles from './page.module.css';

// Podaci dolaze iz baze (Data Cache sa tagovima); početna se ne prerenderuje u buildu, da build ne traži bazu.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [featured, searchIndex, demoNotice] = await Promise.all([
    propertyRepository.listFeatured(6),
    propertyRepository.listFilterIndex(),
    showDemoNotice(),
  ]);
  // Newest listings, without repeating the featured ones shown above.
  const latest = await propertyRepository.listLatest(
    3,
    featured.map((p) => p.id),
  );

  return (
    <>
      <Hero>
        <SearchStrip index={searchIndex} />
      </Hero>

      <section className={styles.section} aria-labelledby="featured-title">
        <div className="container">
          <SectionHeader
            id="featured-title"
            eyebrow="Izdvojeno"
            title="Izdvojena ponuda"
            intro={
              demoNotice
                ? 'Prikazani oglasi su demonstracijski primjeri koji pokazuju kako će ponuda izgledati na sajtu.'
                : undefined
            }
            action={
              <Link href="/prodaja" className={textLinkClass}>
                Cijela ponuda
                <Icon name="arrow-right" size={18} />
              </Link>
            }
          />
          <PropertyGrid properties={featured} showTransaction />
        </div>
      </section>

      {latest.length > 0 && (
        <section className={`${styles.section} ${styles.locations}`} aria-labelledby="latest-title">
          <div className="container">
            <SectionHeader
              id="latest-title"
              eyebrow="Novo u ponudi"
              title="Najnoviji oglasi"
              action={
                <Link href="/nekretnine" className={textLinkClass}>
                  Svi oglasi
                  <Icon name="arrow-right" size={18} />
                </Link>
              }
            />
            <PropertyGrid properties={latest} showTransaction />
          </div>
        </section>
      )}

      <AgencyIntro />
      <OwnersSection />
      <ContactSection />
    </>
  );
}
