import Link from 'next/link';
import { AgencyIntro } from '@/components/home/AgencyIntro';
import { Hero } from '@/components/home/Hero';
import { LocationPanels } from '@/components/home/LocationPanels';
import { OwnerCta } from '@/components/home/OwnerCta';
import { SearchStrip } from '@/components/home/SearchStrip';
import { PropertyGrid } from '@/components/property/PropertyGrid';
import { textLinkClass } from '@/components/ui/button';
import { Icon } from '@/components/ui/Icon';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { agency } from '@/config/agency';
import { cities } from '@/data/locations';
import { propertyRepository } from '@/data/repository';
import styles from './page.module.css';

export default async function HomePage() {
  const [featured, saleCounts] = await Promise.all([
    propertyRepository.listFeatured(6),
    propertyRepository.countByCity('sale'),
  ]);

  return (
    <>
      <Hero />
      <SearchStrip />

      <section className={styles.section} aria-labelledby="featured-title">
        <div className="container">
          <SectionHeader
            id="featured-title"
            eyebrow="Izdvojeno"
            title="Izdvojena ponuda"
            intro={
              agency.demoMode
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

      <section className={`${styles.section} ${styles.locations}`} aria-labelledby="locations-title">
        <div className="container">
          <SectionHeader
            id="locations-title"
            eyebrow="Lokacije"
            title="Popularne lokacije"
            intro="Izaberite grad i pregledajte stanove na prodaju na toj lokaciji."
          />
          <LocationPanels cities={cities} counts={saleCounts} />
        </div>
      </section>

      <AgencyIntro />
      <OwnerCta />
    </>
  );
}
