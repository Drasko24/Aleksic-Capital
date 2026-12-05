/**
 * About page and homepage introduction copy.
 *
 * STATUS: TEMPORARY. Everything here is neutral placeholder copy describing
 * only what is known (the agency brokers apartment sales and rentals in
 * Montenegro). No history, figures, credentials or owner details are claimed.
 * Replace with client-approved text in the next session.
 */
export const aboutContent = {
  isTemporary: false,
  intro: {
    eyebrow: 'O agenciji',
    title: 'Posredovanje u prodaji i izdavanju stanova u Crnoj Gori',
    paragraphs: [
      'Aleksić Capital se bavi posredovanjem u prometu nekretnina — prodajom i izdavanjem stanova u Crnoj Gori. Kupcima i zakupcima nudimo pregledan uvid u ponudu, a vlasnicima nekretnina stručnu podršku od prvog kontakta do realizacije posla.',
    ],
  },
  /** Services: what the agency does, with a link to the matching part of the site. */
  services: [
    {
      title: 'Prodaja stanova',
      text: 'Stanovi na prodaju sa ključnim podacima, fotografijama i mogućnošću slanja upita za svaki oglas.',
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
  team: {
    eyebrow: 'Naš tim',
    title: 'Ljudi iza agencije',
  },
  homeIntro: {
    eyebrow: 'O agenciji',
    title: 'Stanovi za život, ulaganje i zakup',
    text: 'Aleksić Capital posreduje u prodaji i izdavanju stanova u Crnoj Gori. Ponuda je organizovana tako da brzo pronađete ono što vam je važno: lokaciju, strukturu, površinu i cijenu.',
    // Client-supplied photographs (docs/assets/raw): horizontal2 from 768px up, vertical2 on phones.
    image: {
      desktop: 'horizontal2',
      mobile: 'vertical2',
      alt: 'Savremena kuća sa natkrivenom terasom i travnjakom uz obalu, s pogledom na zaliv',
    },
  },
} as const;
