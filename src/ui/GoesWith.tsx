import { useMemo } from 'react';
import { goesWith } from '../lib/goesWith';
import { CATEGORY_LABELS, type Item } from '../lib/types';
import { ItemImage } from './ItemThumb';
import { go, useApp } from './hooks';

/** On an item's page: pieces that pair well with it, by category. */
export function GoesWithSection({ item }: { item: Item }) {
  const { items, outfits } = useApp();
  const groups = useMemo(() => goesWith(item, items, outfits), [item, items, outfits]);
  if (!groups.length) return null;
  return (
    <section className="goes-with" aria-label="Goes with">
      <h2 className="section">Goes with</h2>
      {groups.map((g) => (
        <div key={g.category} className="goes-group">
          <h3>{CATEGORY_LABELS[g.category]}</h3>
          <div className="similar-thumbs">
            {g.matches.map(({ item: m, together }) => (
              <button
                key={m.id}
                className="similar-thumb"
                title={together ? 'Already together in one of your outfits' : undefined}
                onClick={() => go(`/item/${encodeURIComponent(m.id)}`)}
              >
                <span className="bag-thumb">
                  <ItemImage item={m} />
                  {together && <span className="match-star">★</span>}
                </span>
                <span className="similar-name">{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="hint-block">Based on colours, formality and seasons. ★ = already in one of your outfits.</p>
    </section>
  );
}
