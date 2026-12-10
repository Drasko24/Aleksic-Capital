import type { PropertyImage } from '@/lib/properties/types';
import { imageAsset } from './images';

export interface City {
  id: string;
  name: string;
  /** Locative form used in sentences: "u Podgorici". */
  locative: string;
  image: PropertyImage;
  /** CSS object-position keeping the subject visible in tall crops. */
  focus: string;
}

/**
 * Cities shown in filters and on the "Popularne lokacije" panels.
 * Location photographs are authentic photos of each city (Unsplash location metadata verified).
 */
export const cities: City[] = [
  {
    id: 'podgorica',
    name: 'Podgorica',
    locative: 'u Podgorici',
    image: imageAsset('locations/podgorica.webp', 'Milenijumski most preko Morače u Podgorici', { illustrative: false }),
    focus: '36% 50%',
  },
  {
    id: 'budva',
    name: 'Budva',
    locative: 'u Budvi',
    image: imageAsset('locations/budva.webp', 'Stari grad Budva iz vazduha, okružen morem', { illustrative: false }),
    focus: '50% 60%',
  },
  {
    id: 'tivat',
    name: 'Tivat',
    locative: 'u Tivtu',
    image: imageAsset('locations/tivat.webp', 'Pogled na Tivatski zaliv i planine iznad grada', { illustrative: false }),
    focus: '50% 50%',
  },
  {
    id: 'bar',
    name: 'Bar',
    locative: 'u Baru',
    image: imageAsset('locations/bar.webp', 'Centar Bara iz vazduha sa hramom Svetog Jovana Vladimira', { illustrative: false }),
    focus: '53% 50%',
  },
];

export const cityIds = cities.map((c) => c.id);

export function getCity(id: string): City | undefined {
  return cities.find((c) => c.id === id);
}
