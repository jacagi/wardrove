import { useMemo, useState } from 'react';
import { normalizeTag } from '../lib/tags';
import { TAG_GROUPS, VOCAB_TAGS, fixTag, type FieldMove } from '../lib/vocab';
import { Icon } from './Icon';

/** Common words offered for outfits before they have their own tags. */
const OUTFIT_STARTERS = ['weekend', 'office', 'date night', 'travel', 'summer', 'go-to', 'dinner', 'holiday'];

/**
 * Tags as removable chips. Type a tag and press Enter / "Add" (a comma also
 * works); tap a suggestion to add it.
 *
 * With `vocabulary` (garments), tags follow the wardrobe's tag system:
 * synonyms and typos are corrected, words that belong to another field
 * ("casual", "summer") go to that field instead, and **Browse tags** shows
 * every tag by group (style, role, feel, details, your own).
 */
export function TagInput(props: {
  value: string[];
  /** `move`: a typed word belongs to another field (occasions/seasons) instead. */
  onChange: (tags: string[], move?: FieldMove) => void;
  /** Tags used elsewhere, most used first. */
  known: string[];
  vocabulary?: boolean;
}) {
  const { value, onChange, known, vocabulary } = props;
  const [text, setText] = useState('');
  const [note, setNote] = useState<string>();
  const [browse, setBrowse] = useState(false);

  const add = (raw: string) => {
    const next = [...value];
    const notes: string[] = [];
    let move: FieldMove | undefined;
    for (const t of raw.split(',').map(normalizeTag).filter(Boolean)) {
      const f = vocabulary ? fixTag(t) : ({ kind: 'keep', tag: t } as const);
      if (f.kind === 'keep' && !next.includes(f.tag)) next.push(f.tag);
      else if (f.kind === 'rename') {
        if (!next.includes(f.to)) next.push(f.to);
        notes.push(`“${t}” added as “${f.to}”.`);
      } else if (f.kind === 'move') {
        move = {
          occasions: [...(move?.occasions ?? []), ...(f.to.occasions ?? [])],
          seasons: [...(move?.seasons ?? []), ...(f.to.seasons ?? [])],
        };
        notes.push(
          `“${t}” is ${f.to.occasions ? 'an occasion' : 'a season'}: set under ${f.to.occasions ? 'Occasions' : 'Seasons'} instead.`,
        );
      } else if (f.kind === 'drop')
        notes.push(`“${t}” is ${f.reason.replace('already covered by', 'already a')}: not added as a tag.`);
    }
    if (next.length !== value.length || move) onChange(next, move);
    setNote(notes.join(' ') || undefined);
    setText('');
  };

  const toggle = (t: string) => {
    setNote(undefined);
    onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t]);
  };

  // Wardrobe tags that are still good tags (not "casual", "navy"…).
  const own = useMemo(
    () => known.filter((t) => !vocabulary || (fixTag(t).kind === 'keep' && !VOCAB_TAGS.includes(t))),
    [known, vocabulary],
  );

  const suggestions = useMemo(() => {
    const q = normalizeTag(text);
    const usable = vocabulary ? known.filter((t) => fixTag(t).kind === 'keep') : known;
    const starters = vocabulary ? VOCAB_TAGS : OUTFIT_STARTERS;
    const pool = [...usable, ...starters.filter((t) => !usable.includes(t))];
    return pool.filter((t) => !value.includes(t) && (!q || t.includes(q))).slice(0, q ? 8 : 10);
  }, [known, value, text, vocabulary]);

  const typedFix = vocabulary && text.trim() ? fixTag(text) : undefined;

  return (
    <div className="tag-input">
      {value.length > 0 && (
        <div className="chips">
          {value.map((t) => (
            <span key={t} className="chip tag-chip on">
              {t}
              <button type="button" aria-label={`Remove tag ${t}`} onClick={() => toggle(t)}>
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
          placeholder={
            value.length ? 'Add another tag…' : vocabulary ? 'Type a tag, e.g. preppy' : 'Type a tag, e.g. weekend'
          }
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
      {typedFix && typedFix.kind !== 'keep' && (
        <p className="hint-block tag-note">
          {typedFix.kind === 'rename'
            ? `Will be added as “${typedFix.to}”.`
            : typedFix.kind === 'move'
              ? `That's ${typedFix.to.occasions ? 'an occasion' : 'a season'}: it will be set there instead.`
              : `That's ${typedFix.reason.replace('already covered by', 'already a')}.`}
        </p>
      )}
      {note && !text && (
        <p className="hint-block tag-note" role="status">
          {note}
        </p>
      )}
      {!browse && suggestions.length > 0 && (
        <div className="chips suggestions" aria-label="Suggested tags">
          {suggestions.map((t) => (
            <button type="button" key={t} className="chip suggestion" onClick={() => add(t)}>
              + {t}
            </button>
          ))}
        </div>
      )}
      {vocabulary && (
        <button type="button" className="link tag-browse" aria-expanded={browse} onClick={() => setBrowse((b) => !b)}>
          {browse ? 'Hide tag list' : 'Browse all tags'}
        </button>
      )}
      {vocabulary && browse && (
        <div className="tag-groups">
          {[
            ...TAG_GROUPS,
            ...(own.length ? [{ id: 'own', label: 'Your tags', hint: 'your own words', tags: own }] : []),
          ].map((g) => (
            <div key={g.id} className="tag-group" role="group" aria-label={g.label}>
              <span className="tag-group-label">
                {g.label} <span className="hint">· {g.hint}</span>
              </span>
              <div className="chips">
                {g.tags.map((t) => (
                  <button
                    type="button"
                    key={t}
                    className={`chip ${value.includes(t) ? 'on' : ''}`}
                    aria-pressed={value.includes(t)}
                    onClick={() => toggle(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
