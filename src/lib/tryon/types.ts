// Virtual try-on: shared types and the order garments are put on.

import { LAYER_ORDER, type Category, type Item } from '../types';

export type EngineId = 'bria' | 'fashn' | 'gemini';

export interface Engine {
  id: EngineId;
  label: string;
  description: string;
  /** Rough price shown in the app (the service bills it, not Wardrove). */
  price: string;
  provider: 'fal' | 'gemini';
  /** Most garments it takes in one image. */
  maxGarments: number;
}

export const ENGINES: Engine[] = [
  {
    id: 'bria',
    label: 'Quick',
    description: 'Up to 3 pieces in one image. Cheapest.',
    price: '≈ $0.04 per image',
    provider: 'fal',
    maxGarments: 3,
  },
  {
    id: 'fashn',
    label: 'Best quality',
    description: 'Tops, bottoms and dresses, one by one. Keeps logos and prints best.',
    price: '≈ $0.075 per piece',
    provider: 'fal',
    maxGarments: 4,
  },
  {
    id: 'gemini',
    label: 'Whole outfit',
    description: 'Everything in one image, shoes and accessories too.',
    price: '≈ $0.03–0.07 per image',
    provider: 'gemini',
    maxGarments: 8,
  },
];

export const GEMINI_MODELS = [
  { id: 'gemini-3.1-flash-image', label: 'Nano Banana 2 (≈ $0.07)' },
  { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (≈ $0.03, newer)' },
] as const;

export interface Garment {
  item: Item;
  image: Blob;
}

export interface TryOnInput {
  /** Full-body photo of the person. */
  person: Blob;
  garments: Garment[];
}

export class TryOnError extends Error {}

/** Garment kinds the single-garment models understand. */
export type GarmentKind = 'top' | 'bottom' | 'full' | 'outer';

export function garmentKind(c: Category): GarmentKind | null {
  switch (c) {
    case 'top':
    case 'activewear':
    case 'sleepwear':
      return 'top';
    case 'bottom':
      return 'bottom';
    case 'dress':
    case 'suit':
    case 'swimwear':
      return 'full';
    case 'outerwear':
      return 'outer';
    default:
      return null; // shoes, bags, accessories, underwear: not supported one by one
  }
}

/** Put clothes on in a sensible order: one-pieces, bottoms, tops, then outerwear. */
export function dressingOrder(garments: Garment[]): Garment[] {
  const rank = (g: Garment) => {
    const k = garmentKind(g.item.category);
    return k === 'full' ? 0 : k === 'bottom' ? 1 : k === 'top' ? 2 : k === 'outer' ? 3 : 4;
  };
  return [...garments].sort(
    (a, b) => rank(a) - rank(b) || LAYER_ORDER.indexOf(a.item.category) - LAYER_ORDER.indexOf(b.item.category),
  );
}
