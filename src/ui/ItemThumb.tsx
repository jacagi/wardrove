import type { Item } from '../lib/types';
import { useRepoImage } from './hooks';

/** An item's thumbnail image (fills its positioned container). */
export function ItemImage({ item }: { item: Item }) {
  const url = useRepoImage(item.thumb, item.updatedAt);
  return url ? <img src={url} alt="" loading="lazy" /> : <span className="skeleton fill" />;
}
