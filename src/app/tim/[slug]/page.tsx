import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OwnerCta } from '@/components/home/OwnerCta';
import { Icon } from '@/components/ui/Icon';
import { agency, ageOn } from '@/config/agency';
import styles from './page.module.css';

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return agency.team.map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const member = agency.team.find((m) => m.slug === slug);
  if (!member) return {};
  return {
    title: `${member.name} — ${member.role}`,
    description: `${member.name}, ${member.role} — Aleksić Capital.`,
    alternates: { canonical: `/tim/${member.slug}` },
  };
}

export default async function TeamMemberPage({ params }: Params) {
  const { slug } = await params;
  const member = agency.team.find((m) => m.slug === slug);
  if (!member) notFound();

  return (
    <>
      <article className={`container ${styles.page}`}>
        <Link href="/o-nama" className={styles.back}>
          <Icon name="arrow-left" size={16} />
          Naš tim
        </Link>
        <div className={styles.grid}>
          <div className={styles.portrait}>
            <Image
              src={member.photo.src}
              alt={member.photo.alt}
              fill
              priority
              sizes="(min-width: 1024px) 42vw, 92vw"
              quality={85}
              className={styles.image}
            />
          </div>
          <div className={styles.content}>
            <p className={styles.eyebrow}>Naš tim</p>
            <h1 className={styles.name}>{member.name}</h1>
            <p className={styles.role}>{member.role}</p>
            <dl className={styles.facts}>
              <div>
                <dt>Godine</dt>
                <dd className="tabular">{ageOn(member.birthDate)}</dd>
              </div>
              <div>
                <dt>Iskustvo u prometu nekretnina</dt>
                <dd className="tabular">{member.experienceYears} god.</dd>
              </div>
            </dl>
            <div className={styles.bio}>
              {member.bio.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      </article>
      <OwnerCta />
    </>
  );
}
