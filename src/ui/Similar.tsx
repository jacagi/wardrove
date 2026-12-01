import { useMemo } from 'react';
import { findSimilar } from '../lib/similar';
import type { Item } from '../lib/types';
import { app } from '../state/app';
import { ItemImage } from './ItemThumb';
import { go, useApp } from './hooks';
import { Icon } from './Icon';

function useSimilar(item: Item) {
  const { items } = useApp();
  return useMemo(() => findSimilar(item, items), [item, items]);
}

function Thumbs({ items }: { items: Item[] }) {
  return (
    <div className="similar-thumbs">
      {items.slice(0, 4).map((i) => (
        <button key={i.id} className="similar-thumb" onClick={() => go(`/item/${encodeURIComponent(i.id)}`)}>
          <span className="bag-thumb">
            <ItemImage item={i} />
          </span>
          <span className="similar-name">
            {i.name}
            {i.quantity > 1 && ` ×${i.quantity}`}
          </span>
        </button>
      ))}
      {items.length > 4 && <span className="sub">+{items.length - 4} more</span>}
    </div>
  );
}

/** On the review screen of a new item: "you already have this". */
export function DuplicateWarning({ item, onCountedExisting }: { item: Item; onCountedExisting: () => void }) {
  const { same, similar } = useSimilar(item);
  if (!same.length && !similar.length) return null;
  const existing = same[0];
  const all = [...same, ...similar];
  return (
    <div className="banner warn similar-banner" role="status">
      <div className="similar-head">
        <Icon name="copy" />
        <b>
          {existing
            ? 'Looks like you already have this'
            : `You already have ${similar.length} similar ${similar.length > 1 ? 'pieces' : 'piece'}`}
        </b>
      </div>
      <Thumbs items={all} />
      {existing && (
        <button
          className="btn"
          onClick={() => {
            void app.saveItem({ ...existing, quantity: Math.min(99, existing.quantity + 1) });
            onCountedExisting();
          }}
        >
          Same item: count one more ({existing.name} ×{existing.quantity + 1})
        </button>
      )}
    </div>
  );
}

/** On an item's page: other pieces that look like it. */
export function SimilarSection({ item }: { item: Item }) {
  const { same, similar } = useSimilar(item);
  if (!same.length && !similar.length) return null;
  return (
    <section className="similar-section">
      <h2 className="section">Similar in your wardrobe</h2>
      <Thumbs items={[...same, ...similar]} />
      {same.length > 0 && (
        <p className="hint-block">
          {same.length === 1 ? 'One of these looks identical' : 'Some of these look identical'}. If it&rsquo;s the
          same garment, delete the copy and set <i>How many?</i> to {item.quantity + same[0].quantity} instead.
        </p>
      )}
    </section>
  );
}
