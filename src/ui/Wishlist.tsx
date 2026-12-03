import { useMemo, useRef, useState } from 'react';
import { formatMoney } from '../lib/money';
import { shouldBuy, VERDICT_LABELS, type Verdict } from '../lib/shouldBuy';
import type { BuyAnswer } from '../lib/stylist';
import type { Item } from '../lib/types';
import { readClipboard } from '../lib/webimage';
import { localDate } from '../lib/wears';
import { app } from '../state/app';
import { ItemImage } from './ItemThumb';
import { PageBar } from './ItemPage';
import { Collage } from './Outfits';
import { go, useApp } from './hooks';
import { Icon } from './Icon';

/** The wishlist: things you're thinking of buying, each with a quick verdict. */
export function WishlistPage() {
  const { items, outfits } = useApp();
  const wishes = useMemo(
    () => items.filter((i) => i.status === 'wish').sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [items],
  );
  const verdicts = useMemo(
    () => new Map(wishes.map((w) => [w.id, shouldBuy(w, items, outfits).verdict])),
    [wishes, items, outfits],
  );
  const total = wishes.reduce((s, w) => s + w.price * w.quantity, 0);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const add = async (blobs: Blob[]) => {
    if (!blobs.length) return;
    setBusy(true);
    setError(undefined);
    try {
      const ids = await app.addPhotos(blobs, { fromWeb: true, wish: true });
      go(ids.length === 1 ? `/scan/${ids[0]}` : '/scan');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page wishlist-page">
      <PageBar title="Wishlist" />
      <p className="lead">
        Things you&rsquo;re thinking of buying. Each one gets a quick check against what you already own (duplicates,
        what it goes with, gaps it fills); open it for details or to ask Claude.
      </p>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        data-testid="wish-photo-input"
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = '';
          void add(f);
        }}
      />
      <div className="btn-row wish-add">
        <button className="btn primary" onClick={() => go('/wish/add')}>
          <Icon name="globe" /> From a shop website
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            try {
              const { images } = await readClipboard();
              if (images.length) await add(images);
              else setError('No image on the clipboard. Copy the product photo first.');
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <Icon name="clipboard" /> Paste image
        </button>
        <button className="btn" disabled={busy} onClick={() => file.current?.click()}>
          <Icon name="images" /> Photo
        </button>
      </div>
      {error && <p className="hint-block text-warn">{error}</p>}

      {wishes.length ? (
        <>
          <p className="hint-block">
            {wishes.length} item{wishes.length === 1 ? '' : 's'}
            {total ? ` · ${formatMoney(total)}` : ''}
          </p>
          <div className="grid">
            {wishes.map((w) => (
              <WishTile key={w.id} wish={w} verdict={verdicts.get(w.id)!} />
            ))}
          </div>
        </>
      ) : (
        <div className="empty">
          <div className="empty-art">
            <Icon name="gift" size={40} />
          </div>
          <h2>Nothing on your wishlist</h2>
          <p>Add something you saw in a shop to see how it would fit with what you already have.</p>
        </div>
      )}
    </div>
  );
}

function WishTile({ wish, verdict }: { wish: Item; verdict: Verdict }) {
  return (
    <button className="tile" onClick={() => go(`/item/${encodeURIComponent(wish.id)}`)}>
      <div className="tile-img">
        <ItemImage item={wish} />
        <span className={`verdict-badge ${verdict}`}>{VERDICT_LABELS[verdict]}</span>
      </div>
      <div className="tile-meta">
        <div className="tile-name">{wish.name || 'Untitled'}</div>
        <div className="tile-colors">
          <span>{wish.price ? formatMoney(wish.price) : wish.subcategory || wish.category}</span>
        </div>
      </div>
    </button>
  );
}

/** On a wishlist item's page: "I bought it", the quick check, and asking Claude. */
export function WishPanel({ wish }: { wish: Item }) {
  const { items, outfits, wears, config } = useApp();
  const check = useMemo(() => shouldBuy(wish, items, outfits), [wish, items, outfits]);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<BuyAnswer>();
  const [error, setError] = useState<string>();
  const matchPieces = check.matches.flatMap((m) => m.items).slice(0, 10);

  const ask = async () => {
    setAsking(true);
    setError(undefined);
    try {
      const { askShouldBuy } = await import('../lib/stylist');
      setAnswer(
        await askShouldBuy({
          apiKey: config.anthropicKey,
          model: config.model,
          wish,
          items,
          wears,
          quickCheck: check.points.map((p) => p.text),
          note,
          today: localDate(),
        }),
      );
    } catch (e) {
      const { describeTagError } = await import('../lib/tagger');
      setError(describeTagError(e));
    } finally {
      setAsking(false);
    }
  };

  return (
    <section className="card wish-panel" aria-label="Should I buy it?">
      <div className="wish-head">
        <span className="wish-flag">
          <Icon name="gift" size={16} /> On your wishlist
        </span>
        <button
          className="btn small primary"
          onClick={async () => {
            await app.saveItem({ ...wish, status: 'active', bought: wish.bought || localDate().slice(0, 7) });
            go(`/item/${encodeURIComponent(wish.id)}`, true);
          }}
        >
          <Icon name="check" size={16} /> I bought it
        </button>
      </div>

      <h2>Should I buy it?</h2>
      <p className={`verdict ${check.verdict}`}>{VERDICT_LABELS[check.verdict]}</p>
      <ul className="buy-points">
        {check.points.map((p) => (
          <li key={p.text} className={p.good ? 'good' : 'bad'}>
            <Icon name={p.good ? 'check' : 'alert'} size={14} /> {p.text}
          </li>
        ))}
      </ul>
      {matchPieces.length > 0 && (
        <>
          <span className="field-label">Goes with</span>
          <div className="look-pieces small">
            {matchPieces.map((i) => (
              <button
                key={i.id}
                className="look-piece"
                aria-label={i.name}
                title={i.name}
                onClick={() => go(`/item/${encodeURIComponent(i.id)}`)}
              >
                <ItemImage item={i} />
              </button>
            ))}
          </div>
        </>
      )}

      {config.anthropicKey ? (
        <div className="ask-buy">
          <textarea
            className="input"
            rows={2}
            aria-label="Anything Claude should know?"
            placeholder="Anything Claude should know? e.g. for a wedding in June, my budget is tight…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button className="btn" disabled={asking} onClick={() => void ask()}>
            {asking ? <span className="spinner" /> : <Icon name="sparkle" />}{' '}
            {asking ? 'Claude is thinking…' : 'Ask Claude'}
          </button>
        </div>
      ) : (
        <p className="hint-block">Add an Anthropic key in Settings to also ask Claude.</p>
      )}
      {error && <p className="hint-block text-warn">{error}</p>}
      {answer && (
        <div className="buy-answer" aria-label="Claude's answer">
          <p className={`verdict ${answer.verdict}`}>
            <Icon name="sparkle" size={16} /> {VERDICT_LABELS[answer.verdict]}
          </p>
          {answer.summary && <p className="buy-summary">{answer.summary}</p>}
          <ul className="buy-points">
            {answer.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {answer.outfits.map((o) => (
            <div key={o.title} className="ask-outfit">
              <div className="ask-visual">
                <Collage pieces={o.pieces} />
              </div>
              <div className="ask-text">
                <strong>{o.title}</strong>
                <span className="ask-pieces">{o.pieces.map((p) => p.name).join(' · ')}</span>
                <p>{o.why}</p>
              </div>
            </div>
          ))}
          {answer.instead && <p className="ask-note">Instead: {answer.instead}</p>}
        </div>
      )}
    </section>
  );
}
