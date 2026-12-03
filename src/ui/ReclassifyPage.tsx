import { useMemo, useState } from 'react';
import { MODELS } from '../lib/config';
import { formatMoney } from '../lib/money';
import { applySuggestion, diffSuggestion, estimateCost } from '../lib/reclassify';
import { allPhotos, type Item } from '../lib/types';
import { app } from '../state/app';
import { retag, useRetag, type RetagJob } from '../state/reclassify';
import { ItemPicker } from './ItemPicker';
import { ItemImage } from './ItemThumb';
import { PageBar } from './ItemPage';
import { RetagReview } from './Retag';
import { go, useApp } from './hooks';
import { Icon } from './Icon';
import { useUndo } from './useUndo';

/**
 * Re-classify the wardrobe with Claude: choose garments, let Claude look at
 * their photos again (three at a time), then review and apply what changes.
 */
export function ReclassifyPage() {
  const { items, config } = useApp();
  const { jobs, active } = useRetag();
  const active_ = items.filter((i) => i.status === 'active');
  const [chosen, setChosen] = useState<string[] | null>(null); // null = all
  const [picking, setPicking] = useState(false);
  const { notify, bar } = useUndo(8000);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const selection = chosen ?? active_.map((i) => i.id);
  const model = MODELS.find((m) => m.id === config.model);
  const cost = estimateCost(
    selection.map((id) => Math.min(3, allPhotos(byId.get(id) ?? active_[0]).length)),
    config.model,
  );

  const done = jobs.filter((j) => j.status === 'done' && j.result && byId.has(j.id));
  const withChanges = done.filter((j) => diffSuggestion(byId.get(j.id)!, j.result!).length > 0 && j.result!.isGarment);
  const agreeing = done.length - withChanges.length;
  const errors = jobs.filter((j) => j.status === 'error');
  const left = jobs.filter((j) => j.status === 'waiting' || j.status === 'running').length;
  const applied = jobs.filter((j) => j.status === 'applied').length;

  const applyAll = () => {
    const before: Item[] = [];
    const after: Item[] = [];
    for (const j of withChanges) {
      const item = byId.get(j.id)!;
      const fields = diffSuggestion(item, j.result!)
        .filter((c) => c.suggested)
        .map((c) => c.field);
      if (!fields.length) continue;
      before.push(item);
      after.push(applySuggestion(item, j.result!, fields));
    }
    void app.saveItems(after);
    retag.mark(
      withChanges.map((j) => j.id),
      'applied',
    );
    notify(`Updated ${after.length} garment${after.length === 1 ? '' : 's'}`, () => void app.saveItems(before));
  };

  if (!config.anthropicKey)
    return (
      <div className="page">
        <PageBar title="Re-classify with Claude" />
        <p className="lead">This needs an Anthropic API key.</p>
        <button className="btn primary" onClick={() => go('/settings')}>
          Open Settings
        </button>
      </div>
    );

  return (
    <div className="page reclassify-page">
      <PageBar title="Re-classify with Claude" />
      <p className="lead">
        Claude looks at each garment&rsquo;s photos again (up to 3), with what you wrote as a hint, and suggests type,
        colours, material, seasons, occasions, formality, warmth and tags. You review every change before it&rsquo;s
        saved; names are never changed unless you tick them.
      </p>

      {!jobs.length ? (
        <section className="card form" aria-label="Choose garments">
          <p>
            <strong>
              {selection.length} garment{selection.length === 1 ? '' : 's'}
            </strong>{' '}
            {chosen === null ? '(the whole wardrobe)' : ''}
            <button className="link small-link" onClick={() => setPicking(true)}>
              Choose…
            </button>
            {chosen !== null && (
              <button className="link small-link" onClick={() => setChosen(null)}>
                All
              </button>
            )}
          </p>
          <p className="hint-block">
            With {model?.label ?? config.model}: about <strong>{formatMoney(cost, 'USD')}</strong> in total, billed to
            your Anthropic account. Change the model in Settings → AI tagging.
          </p>
          <button className="btn primary" disabled={!selection.length} onClick={() => retag.start(selection)}>
            <Icon name="sparkle" /> Start
          </button>
        </section>
      ) : (
        <section className="card retag-progress" aria-label="Progress">
          <div className="retag-progress-head">
            <span>
              {jobs.length - left} of {jobs.length} done
              {applied ? ` · ${applied} updated` : ''}
              {errors.length ? ` · ${errors.length} failed` : ''}
            </span>
            {left > 0 &&
              (active ? (
                <button className="btn small" onClick={() => retag.stop()}>
                  Stop
                </button>
              ) : (
                <button className="btn small" onClick={() => retag.start([])}>
                  Continue
                </button>
              ))}
            {!left && (
              <button className="btn small" onClick={() => retag.clear()}>
                Start over
              </button>
            )}
          </div>
          <span className="bar-track" aria-hidden>
            <span className="bar-fill" style={{ width: `${(100 * (jobs.length - left)) / jobs.length}%` }} />
          </span>
          {agreeing > 0 && (
            <p className="hint-block">
              <Icon name="check" size={14} /> {agreeing} already match{agreeing === 1 ? 'es' : ''} what Claude sees.
            </p>
          )}
          {withChanges.length > 1 && (
            <button className="btn primary" onClick={applyAll}>
              <Icon name="check" /> Apply all ticked changes ({withChanges.length} garments)
            </button>
          )}
        </section>
      )}

      {withChanges.map((j) => (
        <ResultCard key={j.id} job={j} item={byId.get(j.id)!} notify={notify} />
      ))}
      {errors.map((j) => (
        <section key={j.id} className="card retag-card">
          <strong>{byId.get(j.id)?.name ?? j.id}</strong>
          <p className="hint-block text-warn">{j.error}</p>
          <button className="btn small" onClick={() => retag.start([j.id])}>
            Try again
          </button>
        </section>
      ))}

      {bar}
      {picking && (
        <ItemPicker
          title="Garments to re-classify"
          selected={selection}
          onCancel={() => setPicking(false)}
          onDone={(ids) => {
            setChosen(ids);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

function ResultCard({ job, item, notify }: { job: RetagJob; item: Item; notify: (t: string, u: () => void) => void }) {
  return (
    <section className="card retag-card" aria-label={item.name}>
      <header className="retag-card-head">
        <button
          className="bar-thumb"
          aria-label={`Open ${item.name}`}
          onClick={() => go(`/item/${encodeURIComponent(item.id)}`)}
        >
          <ItemImage item={item} />
        </button>
        <strong>{item.name || item.subcategory}</strong>
      </header>
      <RetagReview
        item={item}
        result={job.result!}
        applyLabel="Apply"
        onApply={(fields) => {
          void app.saveItem(applySuggestion(item, job.result!, fields));
          retag.mark([job.id], 'applied');
          notify(`Updated ${item.name}`, () => void app.saveItem(item));
        }}
        onDismiss={() => retag.mark([job.id], 'dismissed')}
      />
    </section>
  );
}
