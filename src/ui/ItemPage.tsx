import { useLayoutEffect, useState } from 'react';
import type { Item } from '../lib/types';
import { app } from '../state/app';
import { ItemForm } from './ItemForm';
import { back, useApp, useRepoImage } from './hooks';
import { Icon } from './Icon';

export function ItemPage({ id }: { id: string }) {
  const { items, status } = useApp();
  const stored = items.find((i) => i.id === id);
  if (!stored) {
    return (
      <div className="page">
        <PageBar title="" />
        <div className="empty small">{status === 'loading' ? 'Loading…' : 'This item no longer exists.'}</div>
      </div>
    );
  }
  return <ItemEditor key={stored.id + stored.updatedAt} stored={stored} />;
}

function ItemEditor({ stored }: { stored: Item }) {
  const [item, setItem] = useState(stored);
  const photo = useRepoImage(stored.photo, stored.updatedAt);
  const dirty = JSON.stringify(item) !== JSON.stringify(stored);

  const save = async (patch: Partial<Item> = {}) => {
    await app.saveItem({ ...item, needsReview: false, ...patch });
  };

  return (
    <div className="page with-actions">
      <PageBar title={stored.name || 'Item'} />
      <div className="photo">
        {photo ? <img src={photo} alt={stored.name} /> : <div className="skeleton fill" />}
      </div>
      {stored.needsReview && (
        <div className="banner info">
          <Icon name="sparkle" /> Details suggested by Claude. Check them and save.
        </div>
      )}
      <ItemForm item={item} onChange={(next) => setItem(next)} />

      <div className="danger-zone">
        <button
          className="btn"
          onClick={async () => {
            await save({ status: stored.status === 'archived' ? 'active' : 'archived' });
            back();
          }}
        >
          <Icon name="archive" /> {stored.status === 'archived' ? 'Restore to wardrobe' : 'Archive (donated / sold)'}
        </button>
        <button
          className="btn danger"
          onClick={async () => {
            if (!confirm(`Delete "${stored.name}" and its photo?`)) return;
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
            <button className="btn" onClick={() => setItem(stored)} disabled={!dirty}>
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
