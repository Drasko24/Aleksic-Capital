import { siteImages } from '@/data/images';

/**
 * About page and homepage introduction copy.
 *
 * STATUS: TEMPORARY. Everything here is neutral placeholder copy describing
 * only what is known (the agency brokers apartment sales and rentals in
 * Montenegro). No history, figures, credentials or owner details are claimed.
 * Replace with client-approved text in the next session.
 */
export const aboutContent = {
  isTemporary: true,
  intro: {
    eyebrow: 'O agenciji',
    title: 'Posredovanje u prodaji i izdavanju stanova u Crnoj Gori',
    paragraphs: [
      'Aleksić Capital se bavi prodajom i izdavanjem stanova. Ovaj sajt je pripremljen da kupcima, zakupcima i vlasnicima nekretnina omogući pregledan uvid u ponudu i jednostavan kontakt sa agencijom.',
      'Detaljno predstavljanje agencije — način rada, oblasti djelovanja i tim — biće objavljeno nakon što agencija dostavi zvanične informacije.',
    ],
    image: siteImages.editorialCoast,
  },
  /** Services describe what the website supports; refine with the client's own wording. */
  services: [
    {
      title: 'Prodaja stanova',
      text: 'Pregled stanova na prodaju sa ključnim podacima, fotografijama i mogućnošću slanja upita za svaki oglas.',
      href: '/prodaja',
      linkLabel: 'Pogledajte prodaju',
    },
    {
      title: 'Izdavanje stanova',
      text: 'Stanovi za dugoročni zakup sa jasno navedenom mjesečnom cijenom, namještenošću i uslovima zakupa.',
      href: '/izdavanje',
      linkLabel: 'Pogledajte izdavanje',
    },
    {
      title: 'Za vlasnike',
      text: 'Vlasnici koji žele da prodaju ili izdaju stan mogu kontaktirati agenciju i dogovoriti uslove oglašavanja.',
      href: '/kontakt',
      linkLabel: 'Kontaktirajte nas',
    },
  ],
  owners: {
    title: 'Vlasnici agencije',
    pendingNote:
      'Fotografije i biografije vlasnika agencije biće objavljene nakon što ih agencija dostavi. Do tada ovaj odjeljak prikazuje samo neutralne okvire.',
  },
  homeIntro: {
    eyebrow: 'O agenciji',
    title: 'Stanovi za život, ulaganje i zakup',
    text: 'Aleksić Capital posreduje u prodaji i izdavanju stanova u Crnoj Gori. Ponuda je organizovana tako da brzo pronađete ono što vam je važno: lokaciju, strukturu, površinu i cijenu.',
    image: siteImages.editorialBalconies,
  },
} as const;
