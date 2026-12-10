// Polja stvarnih stanova izvučena iz tekstualnih opisa (docs/assets/raw/STANOVI/<STANn>/stann-opis.txt).
// Pravila: samo ono što u opisu jasno piše; nepoznato je izostavljeno. Ovdje NEMA ulica, brojeva stanova, imena zgrada,
// imena vlasnika ni telefona: to su lični podaci (vidi docs/plans/stanovi-uvoz.md). Svi stanovi su izdavanje u Podgorici.
import type { AmenityId, Furnishing, PropertyKind, Structure } from '../../src/lib/properties/types';

export interface StanSpec {
  /** Naziv foldera; ključ idempotentnosti (slug = naslov + folder). */
  folder: string;
  title: string;
  summary: string;
  description: string[];
  kind: PropertyKind;
  /** Izostavljeno kad opis ne kaže broj soba (stan bez strukture ne može ni u nacrt, vidi inventar). */
  structure?: Structure;
  district: string;
  /** Mjesečna cijena u eurima. */
  priceEur: number;
  area: number;
  terraceArea?: number;
  bedrooms?: number;
  bathrooms?: number;
  floor?: number;
  totalFloors?: number;
  furnishing?: Furnishing;
  heating?: string;
  orientation?: string;
  parkingSpaces?: number;
  distanceToCenterM?: number;
  amenities: AmenityId[];
}

export const STAN_CITY = 'podgorica';

export const STANOVI: StanSpec[] = [
  {
    folder: 'STAN1',
    title: 'Namješten jednosoban stan, Pobrežje',
    summary: 'Potpuno namješten jednosoban stan od 45 m² na trećem spratu zgrade sa dva lifta, Pobrežje, Podgorica.',
    description: [
      'Izdaje se lijepo i u potpunosti namješten jednosoban stan površine 45 m², na trećem spratu zgrade sa dva lifta. Stan je spreman za useljenje.',
      'Enterijer je kompletno namješten, a u krugu zgrade je dostupan javni parking.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Pobrežje', priceEur: 400, area: 45, bedrooms: 1, floor: 3,
    furnishing: 'furnished', amenities: ['elevator', 'parking'],
  },
  {
    folder: 'STAN2',
    title: 'Jednosoban stan sa garažnim mjestom, Vezirov most',
    summary: 'Potpuno namješten jednosoban stan od 48 m² na visokom prizemlju, sa garažnim mjestom u cijeni, blizu centra Podgorice.',
    description: [
      'Izdaje se potpuno namješten jednosoban stan površine 48 m², smješten na visokom prizemlju. Lokacija je odlična, u neposrednoj blizini centra grada.',
      'Garažno mjesto je uključeno u cijenu, uz dodatnu mogućnost korišćenja parkinga pod rampom.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Vezirov most', priceEur: 500, area: 48, bedrooms: 1,
    furnishing: 'furnished', parkingSpaces: 1, amenities: ['garage', 'parking'],
  },
  {
    folder: 'STAN3',
    title: 'Dvosoban stan sa dvije terase, Blok 9',
    summary: 'Dvosoban stan od 66 m² na šestom spratu zgrade sa liftom, sa dvije terase, Blok 9, Podgorica.',
    description: [
      'Izdaje se lijepo organizovan dvosoban stan površine 66 m², smješten na šestom spratu stambene zgrade sa liftom.',
      'Stan posjeduje dvije terase, a javni parking je dostupan u blizini zgrade.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'Blok 9', priceEur: 550, area: 66, bedrooms: 2, floor: 6,
    amenities: ['elevator', 'terrace', 'parking'],
  },
  {
    folder: 'STAN4',
    title: 'Jednosoban stan sa terasom, Zabjelo',
    summary: 'Potpuno namješten jednosoban stan od 40 m² na visokom prizemlju, sa prostranom terasom od dodatnih 20 m², Zabjelo.',
    description: [
      'Izdaje se potpuno namješten jednosoban stan površine 40 m² stambenog prostora, sa prostranom terasom od dodatnih 20 m². Stan se nalazi na visokom prizemlju stambene zgrade.',
      'Stan je u potpunosti namješten i spreman za useljenje. Javni parking je dostupan u krugu zgrade.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Zabjelo', priceEur: 400, area: 40, terraceArea: 20, bedrooms: 1,
    furnishing: 'furnished', amenities: ['terrace', 'parking'],
  },
  {
    folder: 'STAN5',
    title: 'Namješten jednosoban stan, Pobrežje',
    summary: 'Potpuno namješten jednosoban stan od 55 m² na drugom spratu zgrade sa liftom, Pobrežje, Podgorica. Odmah useljiv.',
    description: [
      'Izdaje se lijepo i u potpunosti namješten jednosoban stan površine 55 m², na Pobrežju.',
      'Stan se nalazi na drugom spratu stambene zgrade sa liftom, kompletno je namješten i odmah useljiv.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Pobrežje', priceEur: 450, area: 55, bedrooms: 1, floor: 2,
    furnishing: 'furnished', amenities: ['elevator'],
  },
  {
    folder: 'STAN6',
    title: 'Jednosoban stan, City kvart',
    summary: 'Potpuno namješten jednosoban stan od 55 m² na trećem spratu novije zgrade sa liftom, City kvart, Podgorica.',
    description: [
      'Izdaje se lijepo uređen i potpuno namješten jednosoban stan površine 55 m², na atraktivnoj lokaciji u City kvartu.',
      'Stan se nalazi na trećem spratu novije stambene zgrade sa liftom. Odlikuje ga funkcionalan raspored, prijatan ambijent i blizina svih sadržaja neophodnih za svakodnevno funkcionisanje.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'City kvart', priceEur: 500, area: 55, bedrooms: 1, floor: 3,
    furnishing: 'furnished', amenities: ['elevator'],
  },
  {
    folder: 'STAN7',
    title: 'Dvosoban stan, Gintaš',
    summary: 'Komforan dvosoban stan od 70 m² sa balkonom u zgradi sa liftom, u blizini Gintaša, Podgorica. Izdaje se na duži period.',
    description: [
      'Izdaje se komforan dvosoban stan površine 70 m², na duži vremenski period, u blizini Gintaša, u zgradi koja posjeduje lift.',
      'Stan se sastoji od ulaznog hodnika, dnevnog boravka, odvojene kuhinje, predsoblja, dvije spavaće sobe, kupatila i balkona. Funkcionalan raspored i odlična lokacija čine ovaj stan idealnim za udoban život.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'Gintaš', priceEur: 500, area: 70, bedrooms: 2, bathrooms: 1,
    amenities: ['elevator', 'balcony'],
  },
  {
    folder: 'STAN8',
    title: 'Lux jednosoban stan, Central Point',
    summary: 'Luksuzno opremljen jednosoban stan od 50 m² na devetom spratu moderne zgrade sa dva lifta, Central Point, Podgorica.',
    description: [
      'Izdaje se luksuzno opremljen jednosoban stan površine 50 m², na devetom spratu moderne zgrade u Central Pointu.',
      'Stan je potpuno opremljen novim namještajem i stvarima, uz dva lifta u zgradi. Idealan je za one koji žele udobnost, moderan enterijer i odličnu lokaciju.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Central Point', priceEur: 650, area: 50, bedrooms: 1, floor: 9,
    furnishing: 'furnished', amenities: ['elevator'],
  },
  {
    folder: 'STAN9',
    title: 'Jednosoban stan sa garažnim mjestom, New City',
    summary: 'Potpuno namješten jednosoban stan od 45 m² u novogradnji na petom spratu sa liftom, uz garažno mjesto, New City.',
    description: [
      'Izdaje se lijepo i funkcionalno opremljen jednosoban stan površine 45 m², u novogradnji na petom spratu, sa liftom.',
      'Stan je u potpunosti namješten, odličnog rasporeda i na dobroj lokaciji. Uz stan dolazi i garažno mjesto, što predstavlja dodatnu pogodnost.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'New City', priceEur: 600, area: 45, bedrooms: 1, floor: 5,
    furnishing: 'furnished', parkingSpaces: 1, amenities: ['elevator', 'garage', 'new-build'],
  },
  {
    // Opis ne kaže broj soba: structure ostaje prazno (stan se ne može sačuvati ni kao nacrt, vidi inventar).
    folder: 'STAN10',
    title: 'Namješten stan, City kvart',
    summary: 'Namješten stan od 47 m² na četvrtom spratu u City kvartu, Podgorica. Izdaje se na duži period.',
    description: [
      'Izdaje se lijepo namješten stan površine 47 m², na četvrtom spratu, u City kvartu.',
      'Stan je kompletno opremljen i izdaje se na duži vremenski period.',
    ],
    kind: 'apartment', district: 'City kvart', priceEur: 500, area: 47, floor: 4, furnishing: 'furnished', amenities: [],
  },
  {
    folder: 'STAN11',
    title: 'Lux jednosoban stan, Tološi',
    summary: 'Lux opremljen jednosoban stan od 41 m² na četvrtom spratu novogradnje u Tološima, sa parking mjestom pod rampom.',
    description: [
      'Izdaje se lux opremljen jednosoban stan površine 41 m², u novogradnji u Tološima. Stan se nalazi na četvrtom spratu i izdaje se potpuno opremljen.',
      'Uz stan je obezbijeđeno i parking mjesto na otvorenom, pod rampom.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Tološi', priceEur: 550, area: 41, bedrooms: 1, floor: 4,
    furnishing: 'furnished', parkingSpaces: 1, amenities: ['parking', 'new-build'],
  },
  {
    folder: 'STAN12',
    title: 'Jednosoban stan sa terasom, centar Podgorice',
    summary: 'Renoviran jednosoban stan od 58 m² na devetom spratu zgrade sa liftom, sa terasom, u samom centru Podgorice.',
    description: [
      'Izdaje se renoviran, komforan jednosoban stan površine 58 m², u samom centru Podgorice.',
      'Stan se nalazi na devetom spratu zgrade sa liftom i posjeduje terasu. U spavaćoj sobi nalaze se bračni i singl krevet, što stan čini pogodnim za različite potrebe.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Centar', priceEur: 430, area: 58, bedrooms: 1, floor: 9,
    amenities: ['elevator', 'terrace'],
  },
  {
    folder: 'STAN13',
    title: 'Jednosoban stan sa terasom, Stari Aerodrom',
    summary: 'Potpuno namješten jednosoban stan od 40 m² na četvrtom spratu novije zgrade sa liftom, sa terasom, Stari Aerodrom.',
    description: [
      'Izdaje se jednosoban stan površine 40 m², smješten na četvrtom spratu novije stambene zgrade sa liftom.',
      'Stan je potpuno namješten, ima terasu i jugoistočnu orijentaciju. U krugu zgrade je dostupan javni parking.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Stari Aerodrom', priceEur: 400, area: 40, bedrooms: 1, floor: 4,
    furnishing: 'furnished', orientation: 'Jugoistok', amenities: ['elevator', 'terrace', 'parking'],
  },
  {
    folder: 'STAN14',
    title: 'Lux jednosoban stan sa garažom, City Kej',
    summary: 'Lux namješten jednosoban stan od 45 m² na petom spratu zgrade sa liftom, sa garažnim mjestom, City Kej. Odmah useljiv.',
    description: [
      'Izdaje se lux namješten jednosoban stan površine 45 m², na petom spratu zgrade sa liftom, uz garažno mjesto. Stan je odmah useljiv.',
      'Stan je udaljen svega 1,5 km od centra grada, a u neposrednoj blizini nalaze se prodavnice, restorani, kafići, apoteke i svi sadržaji neophodni za lagodan život.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'City Kej', priceEur: 600, area: 45, bedrooms: 1, floor: 5,
    furnishing: 'furnished', parkingSpaces: 1, distanceToCenterM: 1500, amenities: ['elevator', 'garage'],
  },
  {
    folder: 'STAN15',
    title: 'Dvosoban stan sa dva kupatila, kod Krivog mosta',
    summary: 'Potpuno namješten dvosoban stan od 71 m² sa dva kupatila na drugom spratu zgrade sa liftom, kod Krivog mosta.',
    description: [
      'Izdaje se dvosoban stan površine 71 m², na drugom spratu zgrade sa liftom. Stan ima dva kupatila i u potpunosti je namješten.',
      'Grijanje i hlađenje obezbjeđuje multisplit sistem, a u krugu zgrade je dostupan javni parking.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'Kod Krivog mosta', priceEur: 600, area: 71, bedrooms: 2, bathrooms: 2, floor: 2,
    furnishing: 'furnished', heating: 'Multisplit sistem grijanja i hlađenja', amenities: ['elevator', 'air-conditioning', 'parking'],
  },
  {
    folder: 'STAN16',
    title: 'Jednosoban stan sa terasom, Pobrežje',
    summary: 'Potpuno namješten jednosoban stan od 35 m² na drugom spratu zgrade sa liftom, sa terasom, Pobrežje, Podgorica.',
    description: [
      'Izdaje se lijepo i potpuno namješten jednosoban stan površine 35 m², na drugom spratu zgrade sa liftom.',
      'Stan ima terasu i istočnu orijentaciju, a javni parking je dostupan.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Pobrežje', priceEur: 470, area: 35, bedrooms: 1, floor: 2,
    furnishing: 'furnished', orientation: 'Istok', amenities: ['elevator', 'terrace', 'parking'],
  },
  {
    folder: 'STAN17',
    title: 'Jednosoban stan sa terasom, kod Krivog mosta',
    summary: 'Potpuno namješten jednosoban stan od 50 m² na drugom spratu zgrade sa liftom, sa komfornom terasom, kod Krivog mosta.',
    description: [
      'Izdaje se lijepo namješten jednosoban stan površine 50 m², kod Krivog mosta.',
      'Stan se nalazi na drugom spratu stambene zgrade koja posjeduje lift, ima komfornu terasu i u potpunosti je namješten. Javni parking je dostupan u krugu zgrade.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Kod Krivog mosta', priceEur: 450, area: 50, bedrooms: 1, floor: 2,
    furnishing: 'furnished', amenities: ['elevator', 'terrace', 'parking'],
  },
  {
    folder: 'STAN18',
    title: 'Jednosoban stan, Pobrežje',
    summary: 'Potpuno opremljen jednosoban stan od 55 m² na trećem spratu zgrade sa liftom, dvorišna orijentacija, Pobrežje.',
    description: [
      'Izdaje se komforan jednosoban stan površine 55 m², na Pobrežju.',
      'Stan se nalazi na trećem spratu zgrade sa liftom i potpuno je opremljen (ubačen je i novi televizor). Dvorišno je orijentisan, a u krugu zgrade je dostupan javni parking.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Pobrežje', priceEur: 500, area: 55, bedrooms: 1, floor: 3,
    furnishing: 'furnished', orientation: 'Dvorišna', amenities: ['elevator', 'parking'],
  },
  {
    folder: 'STAN19',
    title: 'Jednosoban stan, Pobrežje',
    summary: 'Potpuno namješten jednosoban stan od 40 m² na trećem spratu zgrade sa liftom, Pobrežje, Podgorica.',
    description: [
      'Izdaje se jednosoban stan površine 40 m², na trećem spratu zgrade sa liftom. Stan je u potpunosti namješten.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'Pobrežje', priceEur: 450, area: 40, bedrooms: 1, floor: 3,
    furnishing: 'furnished', amenities: ['elevator'],
  },
  {
    folder: 'STAN20',
    title: 'Dvosoban stan, Blok 9',
    summary: 'Potpuno namješten dvosoban stan od 70 m² na visokom prizemlju, Blok 9, Podgorica.',
    description: [
      'Izdaje se dvosoban stan površine 70 m², na visokom prizemlju. Stan je u potpunosti namješten.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'Blok 9', priceEur: 550, area: 70, bedrooms: 2,
    furnishing: 'furnished', amenities: [],
  },
  {
    folder: 'STAN21',
    title: 'Jednosoban stan sa terasom, City kvart',
    summary: 'Potpuno namješten jednosoban stan od 53 m² na petom spratu zgrade sa liftom, sa prostranom terasom, City kvart.',
    description: [
      'Izdaje se komforan, potpuno namješten jednosoban stan površine 53 m², na petom spratu zgrade sa liftom.',
      'Stan ima prostranu terasu i pogodan je za par ili manju porodicu.',
    ],
    kind: 'apartment', structure: 'one-bedroom', district: 'City kvart', priceEur: 550, area: 53, bedrooms: 1, floor: 5,
    furnishing: 'furnished', amenities: ['elevator', 'terrace'],
  },
  {
    folder: 'STAN22',
    title: 'Dvosoban stan, iza Delte',
    summary: 'Potpuno namješten dvosoban stan od 56 m² na petom spratu zgrade sa liftom, iza Delte, uz veliki parking u krugu zgrade.',
    description: [
      'Izdaje se dvosoban stan površine 56 m², na petom spratu zgrade sa liftom. Stan je u potpunosti namješten.',
      'U krugu zgrade je veliki parking. Odlična lokacija i funkcionalan prostor za udoban život.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'Iza Delte', priceEur: 600, area: 56, bedrooms: 2, floor: 5,
    furnishing: 'furnished', amenities: ['elevator', 'parking'],
  },
  {
    folder: 'STAN23',
    title: 'Luksuzan dvosoban stan sa garažnim mjestom, City kvart',
    summary: 'Luksuzno i kompletno namješten dvosoban stan od 70 m² na trećem spratu zgrade sa dva lifta, uz garažno mjesto, City kvart.',
    description: [
      'Izdaje se luksuzan dvosoban stan površine 70 m², na trećem spratu zgrade sa dva lifta. Stan je luksuzno i kompletno namješten, a uz njega ide garažno mjesto.',
      'Postoji mogućnost namještanja druge sobe.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'City kvart', priceEur: 850, area: 70, bedrooms: 2, floor: 3,
    furnishing: 'furnished', parkingSpaces: 1, amenities: ['elevator', 'garage'],
  },
  {
    folder: 'STAN24',
    title: 'Dvosoban dupleks stan, Blok 9',
    summary: 'Klimatizovan, namješten dvosoban dupleks stan od 64 m² sa dvije terase na četvrtom spratu zgrade sa liftom, Blok 9.',
    description: [
      'Izdaje se dvosoban dupleks stan površine 64 m², na četvrtom spratu (od šest) zgrade sa liftom.',
      'Na prvom nivou nalaze se dnevni boravak, kuhinja i trpezarija, manje kupatilo i terasa, a na spratu dvije spavaće sobe i kupatilo. Stan ima terasu na oba nivoa, klimatizovan je na oba nivoa, u potpunosti je namješten i spreman za useljenje.',
      'Postoji mogućnost doplate za garažno mjesto u iznosu od 50 €. Navedena cijena je cijena stana bez garažnog mjesta.',
    ],
    kind: 'duplex', structure: 'two-bedroom', district: 'Blok 9', priceEur: 600, area: 64, bedrooms: 2, bathrooms: 2, floor: 4, totalFloors: 6,
    furnishing: 'furnished', amenities: ['elevator', 'terrace', 'air-conditioning'],
  },
  {
    folder: 'STAN25',
    title: 'Dvosoban stan sa terasom, centar Podgorice',
    summary: 'Potpuno opremljen dvosoban stan od 55 m² sa terasom na trećem spratu zgrade bez lifta, u centru Podgorice.',
    description: [
      'Izdaje se dvosoban stan površine 55 m², u centru Podgorice. Stan se nalazi na trećem spratu u zgradi bez lifta, potpuno je opremljen i posjeduje terasu.',
      'Smještaj u centru grada znači da su svi važni sadržaji u blizini.',
    ],
    kind: 'apartment', structure: 'two-bedroom', district: 'Centar', priceEur: 550, area: 55, bedrooms: 2, floor: 3,
    furnishing: 'furnished', amenities: ['terrace'],
  },
];
