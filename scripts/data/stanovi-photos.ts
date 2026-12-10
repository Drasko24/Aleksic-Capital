// Redoslijed fotografija po stanu (naslovna prva) i istaknuti oglasi. Brojevi su indeksi u listi fajlova foldera
// sortiranoj po imenu (`.sort()`); uvoz provjerava da je svaki folder potpuna permutacija. Izbor: svijetle, reprezentativne
// fotografije dnevnog boravka prve, zatim kuhinja, spavaće sobe, terasa, hodnik i kupatila.
export const PHOTO_ORDER: Record<string, number[]> = {
  STAN1: [0, 4, 6, 5, 1, 2, 3, 7],
  STAN2: [2, 3, 4, 0, 1, 6, 5, 7],
  STAN3: [0, 1, 3, 4, 5, 2],
  STAN4: [6, 2, 5, 0, 4, 1, 7, 3, 8],
  STAN5: [8, 6, 3, 0, 7, 1, 4, 2, 5],
  STAN6: [6, 7, 2, 0, 1, 5, 3, 4],
  STAN7: [0, 3, 4, 7, 1, 5, 2, 6, 8],
  STAN8: [5, 7, 9, 8, 3, 4, 6, 2, 1, 0],
  STAN9: [6, 3, 2, 4, 7, 0, 1, 5],
  STAN10: [4, 0, 1, 3, 2],
  STAN11: [2, 1, 0, 3, 4, 5],
  STAN12: [6, 5, 2, 0, 7, 3, 4, 1],
  STAN13: [6, 4, 0, 2, 5, 3, 1],
  STAN14: [5, 6, 1, 2, 0, 4, 3],
  STAN15: [2, 6, 7, 8, 4, 0, 5, 3, 1],
  STAN16: [4, 3, 6, 7, 8, 0, 1, 2, 5],
  STAN17: [5, 3, 0, 1, 2, 4, 6],
  STAN18: [8, 2, 1, 5, 0, 7, 4, 3, 6],
  STAN19: [6, 3, 2, 7, 1, 4, 5, 0],
  STAN20: [3, 4, 2, 5, 0, 1, 7, 6],
  STAN21: [2, 7, 1, 9, 4, 5, 0, 6, 3, 8],
  STAN22: [7, 1, 5, 4, 3, 6, 2, 8, 0],
  STAN23: [0, 2, 3, 4, 6, 5, 7, 8, 1],
  STAN24: [3, 8, 0, 2, 4, 1, 5, 9, 6, 7],
  STAN25: [8, 3, 7, 1, 6, 5, 4, 0, 2],
};

/** Najviše 6 (MAX_FEATURED). */
export const FEATURED: readonly string[] = ['STAN23', 'STAN8', 'STAN11', 'STAN14', 'STAN3', 'STAN6'];
