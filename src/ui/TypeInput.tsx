import { useMemo } from 'react';
import type { Category } from '../lib/types';
import { fixType, typesFor } from '../lib/vocab';

/**
 * The garment type, with the names this wardrobe already uses (and common
 * ones) as suggestions, so the same thing always gets the same name. A
 * misspelt or non-standard name gets a one-tap fix ("khakis" → "chinos").
 */
export function TypeInput(props: {
  value: string;
  category: Category;
  /** Types already used in the wardrobe for this category, most used first. */
  known: string[];
  /** `tags`: details split off the name ("embroidered t-shirt" → "embroidered"). */
  onChange: (type: string, tags?: string[]) => void;
}) {
  const { value, category, known, onChange } = props;
  const q = value.trim().toLowerCase();
  const fix = useMemo(() => (q ? fixType(value, category) : undefined), [q, value, category]);
  const isKnown = known.includes(value) || typesFor(category).includes(value);

  const suggestions = useMemo(() => {
    const pool = [...new Set([...known, ...typesFor(category)])];
    return pool.filter((t) => t !== q && (!q || t.includes(q))).slice(0, q ? 6 : 8);
  }, [known, category, q]);

  const showFix = fix && fix.type !== value;
  return (
    <div className="type-input">
      <input
        className="input"
        aria-label="Type"
        value={value}
        placeholder="e.g. t-shirt, chinos, sneakers"
        autoCapitalize="off"
        onChange={(e) => onChange(e.target.value)}
      />
      {(showFix || (!isKnown && suggestions.length > 0)) && (
        <div className="chips suggestions" aria-label="Suggested types">
          {showFix && (
            <button type="button" className="chip on" onClick={() => onChange(fix.type, fix.tags)}>
              Use “{fix.type}”{fix.tags.length ? ` + tag ${fix.tags.join(', ')}` : ''}
            </button>
          )}
          {!isKnown &&
            suggestions
              .filter((t) => !showFix || t !== fix.type)
              .map((t) => (
                <button type="button" key={t} className="chip suggestion" onClick={() => onChange(t)}>
                  {t}
                </button>
              ))}
        </div>
      )}
    </div>
  );
}
