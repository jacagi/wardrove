import { useLayoutEffect, useState } from 'react';
import { CONDITION_LABELS, LET_GO_LABELS, allPhotos, needsFixing, withMainPhoto, withReplacedPhoto, withoutPhoto, type Item, type PhotoRef } from '../lib/types';
import { app } from '../state/app';
import { ItemForm } from './ItemForm';
import { back, go, useApp } from './hooks';
import { OutfitList } from './Outfits';
import { PhotoGallery } from './Photos';
import { SimilarSection } from './Similar';
import { GoesWithSection } from './GoesWith';
import { TryOnPanel } from './TryOn';
import { Icon } from './Icon';
import { WornButton } from './Worn';
import { LaundryControl } from './Laundry';
import { WishPanel } from './Wishlist';
import { RetagReview } from './Retag';
import { applySuggestion } from '../lib/reclassify';
import type { TagResult } from '../lib/tagger';

export function ItemPage({ id }: { id: string }) {
  const { items, status } = useApp();
  const stored = items.find((i) => i.id === id);
  // Kept here, outside the editor, so the try-on panel stays open when its result is saved.
  const [trying, setTrying] = useState(false);
  if (!stored) {
    return (
      <div className="page">
        <PageBar title="" />
        <div className="empty small">{status === 'loading' ? 'Loading…' : 'This item no longer exists.'}</div>
      </div>
    );
  }
  return (
    <>
      <ItemEditor key={stored.id + stored.updatedAt} stored={stored} onTryOn={() => setTrying(true)} />
      {trying && <TryOnPanel items={[stored]} target={{ kind: 'item', item: stored }} onClose={() => setTrying(false)} />}
    </>
  );
}

function ItemEditor({ stored, onTryOn }: { stored: Item; onTryOn: () => void }) {
  const [item, setItem] = useState(stored);
  const { outfits } = useApp();
  const usedIn = outfits.filter((o) => o.itemIds.includes(stored.id));
  // Photos added in this session (uploaded on save) and repo files to delete.
  const [newFiles, setNewFiles] = useState<Record<string, Blob>>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const dirty = JSON.stringify(item) !== JSON.stringify(stored) || removed.length > 0;

  const save = async (patch: Partial<Item> = {}) => {
    await app.saveItem({ ...item, needsReview: false, ...patch }, newFiles, removed);
  };

  /** Forget a photo file that is no longer used: drop it if not uploaded yet, else delete it on save. */
  const dropFile = (gone: PhotoRef) => {
    if (newFiles[gone.photo]) {
      setNewFiles((f) => {
        const copy = { ...f };
        delete copy[gone.photo];
        delete copy[gone.thumb];
        return copy;
      });
    } else {
      setRemoved((r) => [...r, gone.photo, gone.thumb]);
    }
  };

  const undo = () => {
    setItem(stored);
    setNewFiles({});
    setRemoved([]);
  };

  return (
    <div className="page with-actions">
      <PageBar title={stored.name || 'Item'} />
      <PhotoGallery
        photos={allPhotos(item)}
        local={newFiles}
        version={stored.updatedAt}
        alt={stored.name}
        onAdd={async (blobs) => {
          const { refs, files } = await app.preparePhotos(item.id, blobs);
          setNewFiles((f) => ({ ...f, ...files }));
          setItem((it) => ({ ...it, extraPhotos: [...it.extraPhotos, ...refs] }));
        }}
        onRemove={(i) => {
          const { item: next, removed: gone } = withoutPhoto(item, i);
          if (!gone) return;
          setItem(next);
          dropFile(gone);
        }}
        onReplace={async (i, blob) => {
          const { refs, files } = await app.preparePhotos(item.id, [blob]);
          const { item: next, replaced } = withReplacedPhoto(item, i, refs[0]);
          if (!replaced) return;
          setNewFiles((f) => ({ ...f, ...files }));
          setItem(next);
          dropFile(replaced);
        }}
        onMakeMain={(i) => setItem((it) => withMainPhoto(it, i))}
        onCutout={async (blob) => {
          const { refs, files } = await app.preparePhotos(item.id, [blob]);
          setNewFiles((f) => ({ ...f, ...files }));
          setItem((it) => withMainPhoto({ ...it, extraPhotos: [...it.extraPhotos, ...refs] }, allPhotos(it).length));
        }}
      />
      {stored.status === 'wish' ? (
        <WishPanel wish={stored} />
      ) : (
        <>
          <WornButton itemIds={[stored.id]} price={stored.price * stored.quantity} />
          <LaundryControl item={item} onSave={(patch) => void save(patch)} />
        </>
      )}
      <div className="item-ai-row">
        <button className="btn tryon-btn" onClick={onTryOn}>
          <Icon name="sparkle" /> Try it on
        </button>
        <ReclassifyButton item={item} onApply={(next) => setItem(next)} />
      </div>
      {needsFixing(stored.condition) && (
        <div className="banner warn repair-banner">
          <Icon name="wrench" />
          <span>
            <b>{CONDITION_LABELS[stored.condition]}</b>
            {stored.damage && `: ${stored.damage}`}
          </span>
          <span className="repair-actions">
            {stored.condition === 'needs-repair' && (
              <button className="chip" onClick={() => void app.saveItem({ ...stored, condition: 'at-repair' })}>
                At the tailor
              </button>
            )}
            <button
              className="chip on"
              onClick={() => void app.saveItem({ ...stored, condition: 'good', damage: '' })}
            >
              <Icon name="check" size={16} /> Fixed
            </button>
          </span>
        </div>
      )}
      {stored.letGo && stored.status === 'active' && (
        <div className="banner letgo-banner">
          <Icon name="tag" />
          <span>
            <b>{LET_GO_LABELS[stored.letGo]}</b>
          </span>
          <span className="repair-actions">
            <button className="chip" onClick={() => void app.saveItem({ ...stored, letGo: '' })}>
              Keep it
            </button>
            <button
              className="chip on"
              onClick={async () => {
                await app.saveItem({ ...stored, status: 'archived' });
                back();
              }}
            >
              <Icon name="check" size={16} /> Gone
            </button>
          </span>
        </div>
      )}
      {stored.needsReview && (
        <div className="banner info">
          <Icon name="sparkle" /> Details suggested by Claude. Check them and save.
        </div>
      )}
      <ItemForm item={item} onChange={(next) => setItem(next)} />

      <GoesWithSection item={stored} />
      <SimilarSection item={stored} />

      <section className="item-outfits">
        <h2 className="section">
          Outfits {usedIn.length > 0 && <span className="count">({usedIn.length})</span>}
        </h2>
        {usedIn.length > 0 && <OutfitList outfits={usedIn} />}
        <button className="btn" onClick={() => go(`/outfit/new/${encodeURIComponent(stored.id)}`)}>
          <Icon name="layers" /> Create outfit with this
        </button>
      </section>

      <div className="danger-zone">
        {stored.status !== 'wish' && (
        <button
          className="btn"
          onClick={async () => {
            await save({ status: stored.status === 'archived' ? 'active' : 'archived' });
            back();
          }}
        >
          <Icon name="archive" /> {stored.status === 'archived' ? 'Restore to wardrobe' : 'Archive (donated / sold)'}
        </button>
        )}
        <button
          className="btn danger"
          onClick={async () => {
            const note = usedIn.length ? ` It will also be removed from ${usedIn.length} outfit(s).` : '';
            if (!confirm(`Delete "${stored.name}" and its photos?${note}`)) return;
            await app.deleteItem(stored);
            back();
          }}
        >
          <Icon name="trash" /> Delete
        </button>
      </div>

      <div className="actions">
        {dirty || stored.needsReview ? (
          <>
            <button className="btn" onClick={undo} disabled={!dirty}>
              Undo
            </button>
            <button
              className="btn primary"
              onClick={async () => {
                await save();
                back();
              }}
            >
              <Icon name="check" /> {dirty ? 'Save changes' : 'Looks good'}
            </button>
          </>
        ) : (
          <button className="btn" onClick={() => back()}>
            Done
          </button>
        )}
      </div>
    </div>
  );
}

export function PageBar({ title, right }: { title: string; right?: React.ReactNode }) {
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <header className="pagebar">
      <button className="icon-btn" aria-label="Back" onClick={() => back()}>
        <Icon name="back" />
      </button>
      <h1>{title}</h1>
      <div className="pagebar-right">{right}</div>
    </header>
  );
}

/** "Re-classify with Claude" for one garment: the suggestion goes into the form (you still Save). */
function ReclassifyButton({ item, onApply }: { item: Item; onApply: (next: Item) => void }) {
  const { config } = useApp();
  const [state, setState] = useState<{ busy?: boolean; result?: TagResult; error?: string }>({});
  if (!config.anthropicKey) return null;
  return (
    <>
      <button
        className="btn tryon-btn"
        disabled={state.busy}
        onClick={async () => {
          setState({ busy: true });
          try {
            setState({ result: await app.reclassify(item) });
          } catch (e) {
            const { describeTagError } = await import('../lib/tagger');
            setState({ error: describeTagError(e) });
          }
        }}
      >
        {state.busy ? <span className="spinner" /> : <Icon name="tag" />} {state.busy ? 'Claude is looking…' : 'Re-classify'}
      </button>
      {state.error && <p className="hint-block text-warn item-ai-full">{state.error}</p>}
      {state.result && (
        <div className="item-ai-full">
          <RetagReview
            item={item}
            result={state.result}
            applyLabel="Use"
            onApply={(fields) => {
              onApply(applySuggestion(item, state.result!, fields));
              setState({});
            }}
            onDismiss={() => setState({})}
          />
          <p className="hint">Accepted changes go into the form below: press Save changes to keep them.</p>
        </div>
      )}
    </>
  );
}
