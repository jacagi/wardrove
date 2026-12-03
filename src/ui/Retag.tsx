import { useState } from 'react';
import { diffSuggestion, type RetagField } from '../lib/reclassify';
import type { TagResult } from '../lib/tagger';
import type { Item } from '../lib/types';
import { Icon } from './Icon';

/**
 * Claude's suggestion for a garment next to what's saved, one line per field
 * that would change. Tick what to take; the name is never ticked by default.
 */
export function RetagReview(props: {
  item: Item;
  result: TagResult;
  onApply: (fields: RetagField[]) => void;
  onDismiss: () => void;
  applyLabel?: string;
}) {
  const changes = diffSuggestion(props.item, props.result);
  const [picked, setPicked] = useState<RetagField[]>(() => changes.filter((c) => c.suggested).map((c) => c.field));

  if (!props.result.isGarment)
    return (
      <div className="retag-review">
        <p className="hint-block text-warn">Claude doesn&rsquo;t see a garment in these photos.</p>
        <button className="btn small" onClick={props.onDismiss}>
          OK
        </button>
      </div>
    );

  if (!changes.length)
    return (
      <div className="retag-review">
        <p className="hint-block">
          <Icon name="check" size={14} /> Claude agrees with what you have.
        </p>
        <button className="btn small" onClick={props.onDismiss}>
          OK
        </button>
      </div>
    );

  return (
    <div className="retag-review" role="group" aria-label="Claude's suggestion">
      <ul className="retag-changes">
        {changes.map((c) => (
          <li key={c.field}>
            <label className="retag-change">
              <input
                type="checkbox"
                checked={picked.includes(c.field)}
                onChange={(e) =>
                  setPicked((p) => (e.target.checked ? [...p, c.field] : p.filter((f) => f !== c.field)))
                }
              />
              <span className="retag-field">{c.label}</span>
              <span className="retag-values">
                <span className="retag-from">{c.from || '–'}</span>
                <span aria-hidden> → </span>
                <span className="retag-to">{c.to}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="btn-row">
        <button className="btn small primary" disabled={!picked.length} onClick={() => props.onApply(picked)}>
          <Icon name="check" size={16} /> {props.applyLabel ?? 'Use'} {picked.length} change
          {picked.length === 1 ? '' : 's'}
        </button>
        <button className="btn small" onClick={props.onDismiss}>
          Keep mine
        </button>
      </div>
    </div>
  );
}
