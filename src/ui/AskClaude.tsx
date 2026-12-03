import { useState } from 'react';
import type { StylistAnswer } from '../lib/stylist';
import { autoOutfitName, blankOutfit, newOutfitId, suggestFromItems, type Item } from '../lib/types';
import { getWeather, loadPlace } from '../lib/weather';
import { localDate } from '../lib/wears';
import { app } from '../state/app';
import { Collage } from './Outfits';
import { go, useApp } from './hooks';
import { Icon } from './Icon';
import { useUndo } from './useUndo';

const IDEAS = ['Work day', 'Dinner out', 'A date', 'Job interview', 'Gym', 'Rainy errands', 'Weekend trip'];

/** Today tab: describe the plan, Claude picks outfits from your wardrobe. */
export function AskClaude() {
  const { config, items, wears, outfits } = useApp();
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [answer, setAnswer] = useState<StylistAnswer>();
  const [worn, setWorn] = useState<number[]>([]);
  const { notify, bar } = useUndo();

  if (!config.anthropicKey)
    return (
      <section className="card ask-claude" aria-label="Ask Claude">
        <h2>
          <Icon name="sparkle" size={18} /> Ask Claude
        </h2>
        <p className="hint-block">
          Describe your plans (&ldquo;dinner somewhere nice, it might rain&rdquo;) and Claude picks outfits from your
          wardrobe. Needs an Anthropic API key:{' '}
          <button className="link small-link" onClick={() => go('/settings')}>
            Settings
          </button>
        </p>
      </section>
    );

  const ask = async () => {
    if (!request.trim()) return;
    setBusy(true);
    setError(undefined);
    setAnswer(undefined);
    setWorn([]);
    try {
      const place = loadPlace();
      const weather = place ? await getWeather(place).catch(() => undefined) : undefined;
      const { askStylist } = await import('../lib/stylist');
      setAnswer(
        await askStylist({
          apiKey: config.anthropicKey,
          model: config.model,
          request,
          items,
          wears,
          outfits,
          climate: weather && { ...weather, place: place?.name.split(',')[0] },
          today: localDate(),
        }),
      );
    } catch (e) {
      const { describeTagError } = await import('../lib/tagger');
      setError(describeTagError(e));
    } finally {
      setBusy(false);
    }
  };

  const wearIt = async (i: number, pieces: Item[]) => {
    const w = await app.logWear(pieces.map((p) => p.id));
    setWorn((x) => [...x, i]);
    if (w) notify('Logged as worn today', () => (void app.deleteWear(w.id), setWorn((x) => x.filter((n) => n !== i))));
  };
  const save = async (title: string, pieces: Item[]) => {
    const outfit = {
      ...blankOutfit(newOutfitId()),
      name: title || autoOutfitName(pieces),
      itemIds: pieces.map((p) => p.id),
      ...suggestFromItems(pieces),
    };
    await app.saveOutfit(outfit);
    notify('Saved to your outfits', () => void app.deleteOutfit(outfit));
  };

  return (
    <section className="card ask-claude" aria-label="Ask Claude">
      <h2>
        <Icon name="sparkle" size={18} /> Ask Claude
      </h2>
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <textarea
          className="input"
          rows={2}
          aria-label="What's the plan?"
          placeholder="What’s the plan? e.g. Dinner somewhere nice tonight, with the green khakis"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
        />
        <div className="chip-scroll">
          {IDEAS.map((idea) => (
            <button key={idea} type="button" className="chip" onClick={() => setRequest(idea)}>
              {idea}
            </button>
          ))}
        </div>
        <button className="btn primary" disabled={busy || !request.trim()}>
          {busy ? <span className="spinner" /> : <Icon name="sparkle" />} {busy ? 'Claude is choosing…' : 'Ask'}
        </button>
      </form>
      {error && <p className="hint-block text-warn">{error}</p>}
      {answer && (
        <div className="ask-results">
          {answer.outfits.map((o, i) => (
            <article key={i} className="ask-outfit" aria-label={o.title}>
              <div className="ask-visual">
                <Collage pieces={o.pieces} />
              </div>
              <div className="ask-text">
                <strong>{o.title}</strong>
                <span className="ask-pieces">{o.pieces.map((p) => p.name).join(' · ')}</span>
                <p>{o.why}</p>
                <div className="btn-row">
                  <button
                    className={`btn small ${worn.includes(i) ? '' : 'primary'}`}
                    disabled={worn.includes(i)}
                    onClick={() => void wearIt(i, o.pieces)}
                  >
                    <Icon name="check" size={16} /> {worn.includes(i) ? 'Logged' : 'Wear this'}
                  </button>
                  <button className="btn small" onClick={() => void save(o.title, o.pieces)}>
                    <Icon name="layers" size={16} /> Save
                  </button>
                </div>
              </div>
            </article>
          ))}
          {!answer.outfits.length && <p className="hint-block">Claude didn&rsquo;t find an outfit for that.</p>}
          {answer.note && <p className="ask-note">{answer.note}</p>}
        </div>
      )}
      {bar}
    </section>
  );
}
