import Image from 'next/image';
import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { imageAsset } from '@/data/images';
import { cities } from '@/data/locations';
import { ConceptCard } from '../shared/ConceptCard';
import type { ConceptData } from '../shared/data';
import { HeaderA } from './HeaderA';
import { SentenceSearch } from './SentenceSearch';
import styles from './ConceptA.module.css';

const main = imageAsset('concepts/living-morning-light.webp', 'Dnevni boravak obasjan jutarnjim suncem, sa izlazom na balkon');
const inset = imageAsset('concepts/balcony-coast.webp', 'Pogled sa balkona na more i primorsko naselje');

export function ConceptA({ data }: { data: ConceptData }) {
  return (
    <div className={styles.root}>
      <HeaderA />
      <section className={styles.hero} aria-labelledby="a-title">
        <div className={styles.heroText}>
          <p className={styles.kicker}>Prodaja i izdavanje stanova u Crnoj Gori</p>
          <h1 id="a-title" className={styles.title}>
            Prostor za vaše <em>buduće</em> planove.
          </h1>
          <p className={styles.lead}>
            Stanovi za život, ulaganje i dugoročni zakup — u Podgorici i na primorju, sa jasnim podacima o površini,
            strukturi i cijeni.
          </p>
          <div className={styles.heroLinks}>
            <Link href="/prodaja" className={styles.primary}>
              Pogledajte ponudu
            </Link>
            <ul role="list" className={styles.cityLinks} aria-label="Brzi izbor grada">
              {cities.map((c) => (
                <li key={c.id}>
                  <Link href={`/prodaja?grad=${c.id}`}>{c.name}</Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className={styles.heroMedia}>
          <div className={styles.mainImage}>
            <Image src={main.src} alt={main.alt} fill priority quality={80} sizes="(min-width: 1024px) 56vw, 100vw" />
            <span className={styles.photoNote}>Ilustrativna fotografija</span>
          </div>
          <div className={styles.insetImage}>
            <Image src={inset.src} alt={inset.alt} fill quality={75} sizes="(min-width: 1024px) 18vw, 40vw" />
          </div>
        </div>
      </section>

      <div className={styles.searchWrap}>
        <SentenceSearch />
      </div>

      <section className={styles.featured} aria-labelledby="a-featured">
        <div className={styles.featuredHead}>
          <h2 id="a-featured" className={styles.featuredTitle}>
            Izdvojeno iz ponude
          </h2>
          <p className={styles.featuredNote}>Demonstracijski oglasi — primjeri prikaza ponude.</p>
          <Link href="/prodaja" className={styles.allLink}>
            Svi stanovi
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>
        <ul role="list" className={styles.cards}>
          {data.featured.slice(0, 3).map((p) => (
            <li key={p.id}>
              <ConceptCard property={p} variant="a" sizes="(min-width: 1024px) 30vw, (min-width: 640px) 46vw, 92vw" />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
