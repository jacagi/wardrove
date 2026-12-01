import { useMemo, useState } from 'react';
import { normalizeTag } from '../lib/tags';
import { Icon } from './Icon';

/** Common style words offered before the wardrobe has its own tags. */
const STARTER_TAGS = [
  'basic',
  'classic',
  'minimal',
  'casual',
  'elegant',
  'sporty',
  'vintage',
  'cozy',
  'statement',
  'layering',
  'smart casual',
  'streetwear',
];

/**
 * Tags as removable chips. Type a tag and press Enter / "Add" (a comma also
 * works); tap a suggestion to add it.
 */
export function TagInput(props: {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Tags used elsewhere in the wardrobe, most used first. */
  known: string[];
}) {
  const { value, onChange, known } = props;
  const [text, setText] = useState('');

  const add = (raw: string) => {
    const tags = raw.split(',').map(normalizeTag).filter(Boolean);
    const next = [...value];
    for (const t of tags) if (!next.includes(t)) next.push(t);
    if (next.length !== value.length) onChange(next);
    setText('');
  };

  const suggestions = useMemo(() => {
    const q = normalizeTag(text);
    const pool = [...known, ...STARTER_TAGS.filter((t) => !known.includes(t))];
    return pool.filter((t) => !value.includes(t) && (!q || t.includes(q))).slice(0, q ? 8 : 10);
  }, [known, value, text]);

  return (
    <div className="tag-input">
      {value.length > 0 && (
        <div className="chips">
          {value.map((t) => (
            <span key={t} className="chip tag-chip on">
              {t}
              <button
                type="button"
                aria-label={`Remove tag ${t}`}
                onClick={() => onChange(value.filter((x) => x !== t))}
              >
                <Icon name="x" size={14} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="tag-entry">
        <input
          className="input"
          aria-label="New tag"
          placeholder={value.length ? 'Add another tag…' : 'Type a tag, e.g. minimal'}
          value={text}
          enterKeyHint="done"
          autoCapitalize="off"
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(',')) add(v);
            else setText(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (text.trim()) add(text);
            }
          }}
        />
        <button type="button" className="btn" disabled={!text.trim()} onClick={() => add(text)}>
          Add
        </button>
      </div>
      {suggestions.length > 0 && (
        <div className="chips suggestions" aria-label="Suggested tags">
          {suggestions.map((t) => (
            <button type="button" key={t} className="chip suggestion" onClick={() => add(t)}>
              + {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
