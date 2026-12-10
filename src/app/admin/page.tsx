import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import form from '@/components/ui/form.module.css';
import { getCity } from '@/data/locations';
import { messages } from '@/i18n';
import { AVAILABILITIES } from '@/lib/admin/property-input';
import { listAdminProperties, PAGE_SIZE, type AdminListQuery } from '@/lib/server/admin-properties';
import { requireAdmin } from '@/lib/server/authz';
import { getDb } from '@/lib/server/db';
import { formatNumber } from '@/lib/format';
import styles from './admin.module.css';

export const metadata: Metadata = { title: 'Administracija', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const PUBLICATIONS = { draft: 'Nacrt', published: 'Objavljeno', archived: 'Arhivirano' } as const;

function parseQuery(sp: SP): AdminListQuery & { raw: Record<string, string> } {
  const q = one(sp.q)?.slice(0, 100) ?? '';
  const status = one(sp.status);
  const ponuda = one(sp.ponuda);
  const dostupnost = one(sp.dostupnost);
  const istaknuto = one(sp.istaknuto);
  const page = Number(one(sp.str));
  return {
    q: q || undefined,
    publication: status && status in PUBLICATIONS ? (status as keyof typeof PUBLICATIONS) : undefined,
    transaction: ponuda === 'sale' || ponuda === 'rent' ? ponuda : undefined,
    availability: AVAILABILITIES.find((a) => a === dostupnost),
    featured: istaknuto === 'da' ? true : undefined,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    raw: { q, status: status ?? '', ponuda: ponuda ?? '', dostupnost: dostupnost ?? '', istaknuto: istaknuto ?? '' },
  };
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const query = parseQuery(sp);
  const { rows, total, page, pages } = await listAdminProperties(getDb(), query);

  const href = (p: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(query.raw)) if (v) u.set(k, v);
    if (p > 1) u.set('str', String(p));
    const s = u.toString();
    return s ? `/admin?${s}` : '/admin';
  };
  const filtered = Object.values(query.raw).some(Boolean);

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>Oglasi</h1>
          <p className={styles.sub}>{one(sp.obrisano) ? 'Nacrt je obrisan. ' : ''}Pretraga i izmjena oglasa. Objava zahtijeva fotografiju.</p>
        </div>
        <Link href="/admin/nekretnine/nova" className={buttonClass()}>Novi oglas</Link>
      </header>

      <form method="get" action="/admin" className={styles.filters} role="search" aria-label="Pretraga oglasa">
        <div className={`${form.field} ${styles.search}`}>
          <label htmlFor="q" className={form.label}>Pretraga</label>
          <input id="q" name="q" type="search" defaultValue={query.raw.q} placeholder="Naslov, grad, šifra ili adresa" className={form.control} maxLength={100} />
        </div>
        <div className={form.field}>
          <label htmlFor="status" className={form.label}>Status</label>
          <select id="status" name="status" defaultValue={query.raw.status} className={`${form.control} ${form.select}`}>
            <option value="">Svi</option>
            {Object.entries(PUBLICATIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className={form.field}>
          <label htmlFor="ponuda" className={form.label}>Ponuda</label>
          <select id="ponuda" name="ponuda" defaultValue={query.raw.ponuda} className={`${form.control} ${form.select}`}>
            <option value="">Sve</option>
            <option value="sale">{messages.transaction.sale}</option>
            <option value="rent">{messages.transaction.rent}</option>
          </select>
        </div>
        <div className={form.field}>
          <label htmlFor="dostupnost" className={form.label}>Dostupnost</label>
          <select id="dostupnost" name="dostupnost" defaultValue={query.raw.dostupnost} className={`${form.control} ${form.select}`}>
            <option value="">Sve</option>
            {AVAILABILITIES.map((a) => <option key={a} value={a}>{messages.property.status[a]}</option>)}
          </select>
        </div>
        <div className={form.field}>
          <label htmlFor="istaknuto" className={form.label}>Istaknuto</label>
          <select id="istaknuto" name="istaknuto" defaultValue={query.raw.istaknuto} className={`${form.control} ${form.select}`}>
            <option value="">Sve</option>
            <option value="da">Samo istaknuto</option>
          </select>
        </div>
        <div className={styles.actions}>
          <button type="submit" className={buttonClass()}>Primijeni</button>
          {filtered && <Link href="/admin" className={buttonClass({ variant: 'secondary' })}>Poništi</Link>}
        </div>
      </form>

      <p className={styles.count} role="status">
        {total === 0 ? 'Nema oglasa' : `${formatNumber(total)} ${total === 1 ? 'oglas' : 'oglasa'}`}
        {pages > 1 && ` · strana ${page} od ${pages}`}
      </p>

      {rows.length === 0 ? (
        <p className={styles.empty}>{filtered ? 'Nijedan oglas ne odgovara pretrazi.' : 'Još nema oglasa. Počnite sa novim oglasom.'}</p>
      ) : (
        <ul className={styles.rows}>
          {rows.map((r) => (
            <li key={r.id} className={styles.row}>
              <div>
                <Link href={`/admin/nekretnine/${r.id}`} className={styles.rowTitle}>{r.title}</Link>
                <p className={styles.meta}>
                  <span>{getCity(r.city)?.name ?? r.city}</span>
                  <span>{messages.transaction[r.transaction]}</span>
                  {r.priceCents !== null && <span className="tabular">{formatNumber(r.priceCents / 100)} €</span>}
                </p>
              </div>
              <ul className={styles.tags} aria-label="Stanje oglasa">
                <li className={`${styles.tag} ${r.publication === 'published' ? styles.tagPublished : r.publication === 'draft' ? styles.tagDraft : styles.tagArchived}`}>{PUBLICATIONS[r.publication]}</li>
                {r.availability !== 'available' && <li className={styles.tag}>{messages.property.status[r.availability]}</li>}
                {r.featured && <li className={`${styles.tag} ${styles.tagFeatured}`}>Istaknuto</li>}
                {r.isDemo && <li className={styles.tag}>Demo</li>}
              </ul>
              <p className={styles.meta}>
                <span>{r.imageCount} fotografija</span>
                <span>Izmijenjeno {r.updatedAt.toLocaleDateString('sr-Latn-ME')}</span>
              </p>
              <Link href={`/admin/nekretnine/${r.id}`} className={`${buttonClass({ variant: 'secondary', size: 'small' })} ${styles.rowEnd}`} aria-label={`Uredi: ${r.title}`}>Uredi</Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className={styles.pager} aria-label="Strane">
          {page > 1 ? <Link href={href(page - 1)} className={buttonClass({ variant: 'secondary' })} rel="prev">Prethodna</Link> : <span />}
          {page < pages ? <Link href={href(page + 1)} className={buttonClass({ variant: 'secondary' })} rel="next">Sljedeća</Link> : <span />}
        </nav>
      )}
      <p className={styles.count}>Na jednoj strani je najviše {PAGE_SIZE} oglasa.</p>
    </div>
  );
}
