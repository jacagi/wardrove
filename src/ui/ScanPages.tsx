import { useEffect, useRef, useState } from 'react';
import type { Draft } from '../lib/local';
import { app, hasMainPhoto, isDraftReady } from '../state/app';
import { CaptureBar, CaptureInputs, type CaptureHandle } from './Capture';
import { ItemForm, Swatch } from './ItemForm';
import { PhotoGallery } from './Photos';
import { DuplicateWarning } from './Similar';
import { usePasteToAdd } from './usePaste';
import { allPhotos } from '../lib/types';
import { PageBar } from './ItemPage';
import { go, useApp, useBlobUrl } from './hooks';
import { Icon } from './Icon';

function TagStatus({ d }: { d: Draft }) {
  if (d.imported)
    return (
      <span className="status ok">
        <Icon name="clipboard" size={14} /> Details from Claude chat
      </span>
    );
  switch (d.tagStatus) {
    case 'pending':
    case 'running':
      return (
        <span className="status running">
          <span className="spinner" /> Analysing…
        </span>
      );
    case 'done':
      return d.tagError ? (
        <span className="status warn">
          <Icon name="alert" size={14} /> {d.tagError}
        </span>
      ) : (
        <span className="status ok">
          <Icon name="sparkle" size={14} /> Tagged by Claude
        </span>
      );
    case 'error':
      return (
        <span className="status warn">
          <Icon name="alert" size={14} /> {d.tagError}
        </span>
      );
    default:
      return <span className="status">Fill in manually</span>;
  }
}

export function ScanPage() {
  const { drafts, processing, config } = useApp();
  usePasteToAdd();
  const ready = drafts.filter(isDraftReady).length;

  return (
    <div className="page with-actions">
      <PageBar title="Scan" />
      <p className="lead">
        Photograph one item at a time on a plain background (hanging or laid flat).
        {config.anthropicKey
          ? ' Claude fills in the details; review and save.'
          : ' Add an Anthropic API key in Settings to fill details automatically.'}
      </p>
      <CaptureBar />

      {processing > 0 && (
        <div className="banner info">
          <span className="spinner" /> Preparing {processing} photo{processing > 1 ? 's' : ''}…
        </div>
      )}

      {drafts.length > 0 && (
        <>
          <h2 className="section">To review ({drafts.length})</h2>
          <ul className="drafts">
            {drafts.map((d) => (
              <DraftRow key={d.id} d={d} />
            ))}
          </ul>
          <div className="actions">
            <button
              className="btn primary"
              disabled={ready === 0}
              onClick={async () => {
                const n = await app.saveAllDrafts();
                if (n && !app.getState().drafts.length) go('/', true);
              }}
            >
              <Icon name="check" /> Save all{ready < drafts.length ? ' ready' : ''} ({ready})
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function DraftRow({ d }: { d: Draft }) {
  const url = useBlobUrl(d.files[d.item.thumb]);
  const count = 1 + d.item.extraPhotos.length;
  return (
    <li>
      <button className="draft-row" onClick={() => go(`/scan/${d.id}`)}>
        {url ? (
          <img src={url} alt="" />
        ) : (
          <span className="draft-nophoto">
            <Icon name="camera" />
          </span>
        )}
        <span className="draft-meta">
          <span className="draft-name">
            {d.item.name || 'New item'}
            {count > 1 && <span className="photo-count"> · {count} photos</span>}
          </span>
          <span className="tile-colors">
            {d.item.colors.slice(0, 3).map((c) => (
              <Swatch key={c} color={c} size={10} />
            ))}
            <span>{d.item.subcategory}</span>
          </span>
          {!url ? (
            <span className="status warn">
              <Icon name="alert" size={14} /> Needs a photo
            </span>
          ) : (
            <TagStatus d={d} />
          )}
        </span>
        <Icon name="back" size={16} />
      </button>
    </li>
  );
}

export function DraftPage({ id }: { id: string }) {
  const { drafts } = useApp();
  const d = drafts.find((x) => x.id === id);
  const capture = useRef<CaptureHandle>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!d && !saving) go('/scan', true);
  }, [d, saving]);

  const captureInputs = (
    <CaptureInputs ref={capture} onAdded={(ids) => ids[0] && go(`/scan/${ids[0]}`, true)} />
  );

  if (!d) {
    // Just saved via "Save & scan next"; the camera is open on top of this.
    return (
      <div className="page">
        {captureInputs}
        <div className="empty">
          <div className="empty-art ok">
            <Icon name="check" size={40} />
          </div>
          <h2>Saved</h2>
          <p>It will sync to GitHub in the background.</p>
          <button className="btn primary big" onClick={() => capture.current?.openCamera()}>
            <Icon name="camera" /> Take next photo
          </button>
          <button className="btn big" onClick={() => go('/', true)}>
            Back to wardrobe
          </button>
        </div>
      </div>
    );
  }

  const others = drafts.filter((x) => x.id !== id);
  const hasPhoto = hasMainPhoto(d);
  const analysing = d.tagStatus === 'pending' || d.tagStatus === 'running';

  const save = async () => {
    setSaving(true);
    await app.saveDraft(id);
  };

  return (
    <div className="page with-actions">
      {captureInputs}
      <PageBar
        title={d.wish ? 'Wishlist item' : 'Review'}
        right={
          <button
            className="icon-btn"
            aria-label="Discard"
            onClick={() => {
              if (confirm('Discard this photo?')) {
                app.discardDraft(id);
                go(others[0] ? `/scan/${others[0].id}` : '/scan', true);
              }
            }}
          >
            <Icon name="trash" />
          </button>
        }
      />
      {!analysing && (
        <DuplicateWarning
          item={d.item}
          onCountedExisting={() => {
            app.discardDraft(id);
            go(others[0] ? `/scan/${others[0].id}` : '/', true);
          }}
        />
      )}

      <PhotoGallery
        photos={hasPhoto ? allPhotos(d.item) : []}
        optional={!hasPhoto}
        emptyText="Add the product photo"
        local={d.files}
        onAdd={(blobs) => app.addDraftPhotos(id, blobs)}
        onRemove={(i) => app.removeDraftPhoto(id, i)}
        onMakeMain={(i) => app.setDraftMainPhoto(id, i)}
        onCutout={hasPhoto ? (blob) => app.addDraftCutout(id, blob) : undefined}
        onReplace={hasPhoto ? (i, blob) => app.replaceDraftPhoto(id, i, blob) : undefined}
      />
      {!hasPhoto && (
        <p className="hint-block photo-hint">
          Take a photo, pick one from your library, or copy the one you like on the shop page and paste it.
          {/^https?:\/\//i.test(d.item.link) && (
            <>
              {' '}
              <a className="btn small" href={d.item.link} target="_blank" rel="noreferrer">
                <Icon name="external" size={16} /> Open product page
              </a>
            </>
          )}
        </p>
      )}
      <div className="tagbar">
        <TagStatus d={d} />
        {(d.tagStatus === 'error' || d.tagStatus === 'done') && app.getState().config.anthropicKey && (
          <button className="link" onClick={() => app.retag(id)}>
            <Icon name="refresh" size={14} /> Re-analyse
          </button>
        )}
      </div>

      <fieldset className={analysing ? 'analysing' : ''}>
        <ItemForm item={d.item} onChange={(item, field) => app.updateDraft(id, item, field)} />
      </fieldset>

      {d.wish ? (
        <div className="actions">
          <button
            className="btn primary"
            disabled={!hasPhoto}
            onClick={async () => {
              await save();
              go('/wishlist', true);
            }}
          >
            <Icon name="gift" /> Save to wishlist
          </button>
        </div>
      ) : (
      <div className="actions">
        <button
          className="btn"
          disabled={!hasPhoto}
          onClick={async () => {
            await save();
            go(others[0] ? `/scan/${others[0].id}` : '/', true);
          }}
        >
          Save
        </button>
        {others.length ? (
          <button
            className="btn primary"
            disabled={!hasPhoto}
            onClick={async () => {
              await save();
              go(`/scan/${others[0].id}`, true);
            }}
          >
            Save &amp; next ({others.length})
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={!hasPhoto}
            onClick={() => {
              // Open the camera first: it must happen inside the click.
              capture.current?.openCamera();
              void save();
            }}
          >
            <Icon name="camera" /> Save &amp; scan next
          </button>
        )}
      </div>
      )}
    </div>
  );
}
