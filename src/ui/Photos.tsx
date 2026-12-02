import { useRef, useState } from 'react';
import type { PhotoRef } from '../lib/types';
import { readClipboard } from '../lib/webimage';
import { useBlobUrl, useRepoImage } from './hooks';
import { Icon } from './Icon';
import { CutoutEditor } from './Cutout';
import { PhotoEditor } from './PhotoEditor';

/** URL for a photo path: a local (not yet uploaded) blob if there is one, else the repo copy. */
function usePhotoUrl(path: string, local: Record<string, Blob>, version?: unknown) {
  const blob = local[path];
  const localUrl = useBlobUrl(blob);
  const repoUrl = useRepoImage(blob ? undefined : path, version);
  return localUrl ?? repoUrl;
}

function Thumb(props: {
  photo: PhotoRef;
  local: Record<string, Blob>;
  version?: unknown;
  selected: boolean;
  main: boolean;
  onClick: () => void;
  label: string;
}) {
  const url = usePhotoUrl(props.photo.thumb, props.local, props.version);
  return (
    <button
      type="button"
      className={`strip-thumb ${props.selected ? 'on' : ''}`}
      aria-label={props.label}
      aria-pressed={props.selected}
      onClick={props.onClick}
    >
      {url ? <img src={url} alt="" /> : <span className="skeleton fill" />}
      {props.main && <span className="strip-main">Main</span>}
    </button>
  );
}

/**
 * Main photo viewer + strip of all photos of an item, with add / remove /
 * make-main controls.
 */
export function PhotoGallery(props: {
  photos: PhotoRef[];
  local: Record<string, Blob>;
  version?: unknown;
  alt?: string;
  onAdd: (blobs: Blob[]) => Promise<void>;
  onRemove: (index: number) => void;
  onMakeMain: (index: number) => void;
  /** Photos are optional (outfits): allow zero and removing the last one. */
  optional?: boolean;
  emptyText?: string;
  /** Offer "Cut out": the cut-out of the shown photo is added as the new main photo. */
  onCutout?: (blob: Blob) => Promise<void>;
  /** Offer "Edit": the edited copy replaces the photo at that index. */
  onReplace?: (index: number, blob: Blob) => Promise<void>;
}) {
  const { photos, local, version } = props;
  const [selected, setSelected] = useState(0);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [cutting, setCutting] = useState<Blob>();
  const [editing, setEditing] = useState<{ blob: Blob; index: number }>();
  const cam = useRef<HTMLInputElement>(null);
  const lib = useRef<HTMLInputElement>(null);
  const sel = Math.max(0, Math.min(selected, photos.length - 1));
  const current = photos[sel] as PhotoRef | undefined;
  const url = usePhotoUrl(current?.photo ?? '', local, version);
  const canRemove = photos.length > 1 || (props.optional && photos.length === 1);

  const add = async (blobs: Blob[]) => {
    if (!blobs.length) return;
    setMenu(false);
    setBusy(true);
    setError(undefined);
    try {
      await props.onAdd(blobs);
      setSelected(photos.length); // show the first new photo
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** The shown photo as a blob (local copy, or the cached repo image). */
  const currentBlob = async (then: (blob: Blob) => void) => {
    if (!current) return;
    setError(undefined);
    try {
      const blob = local[current.photo] ?? (url ? await (await fetch(url)).blob() : undefined);
      if (!blob) throw new Error('The photo is still loading.');
      then(blob);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const onFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    void add(files);
  };

  return (
    <div className="gallery">
      {editing && props.onReplace && (
        <PhotoEditor
          photo={editing.blob}
          onSave={async (blob) => {
            await props.onReplace!(editing.index, blob);
            setEditing(undefined);
          }}
          onCancel={() => setEditing(undefined)}
        />
      )}
      {cutting && props.onCutout && (
        <CutoutEditor
          photo={cutting}
          onDone={async (blob) => {
            await props.onCutout!(blob);
            setCutting(undefined);
            setSelected(0);
          }}
          secondary={{ label: 'Cancel', onClick: () => setCutting(undefined) }}
        />
      )}
      <input
        ref={cam}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={onFiles}
        data-testid="add-photo-camera"
      />
      <input
        ref={lib}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={onFiles}
        data-testid="add-photo-library"
      />

      {!current ? (
        <button type="button" className="photo-empty" onClick={() => setMenu(true)}>
          <Icon name="camera" size={28} />
          <span>{props.emptyText ?? 'Add a photo'}</span>
        </button>
      ) : (
        <div className="photo">
          {url ? <img src={url} alt={props.alt ?? ''} /> : <div className="skeleton fill" />}
          {(canRemove || props.onCutout || props.onReplace) && (
            <div className="photo-tools">
              {photos.length < 2 ? (
                <span />
              ) : sel > 0 ? (
                <button
                  type="button"
                  className="photo-tool"
                  onClick={() => {
                    props.onMakeMain(sel);
                    setSelected(0);
                  }}
                >
                  <Icon name="star" size={16} /> Make main
                </button>
              ) : (
                <span className="photo-tool static">
                  <Icon name="star" size={16} /> Main
                </span>
              )}
              <span className="photo-tools-right">
                {props.onReplace && (
                <button
                  type="button"
                  className="photo-tool"
                  onClick={() => void currentBlob((blob) => setEditing({ blob, index: sel }))}
                >
                  <Icon name="edit" size={16} /> Edit
                </button>
              )}
              {props.onCutout && (
                  <button type="button" className="photo-tool" onClick={() => void currentBlob(setCutting)}>
                    <Icon name="scissors" size={16} /> Cut out
                  </button>
                )}
                {canRemove && (
                  <button
                    type="button"
                    className="photo-tool"
                    aria-label="Remove this photo"
                    onClick={() => {
                      if (!confirm('Remove this photo?')) return;
                      props.onRemove(sel);
                      setSelected(Math.max(0, sel - 1));
                    }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </span>
            </div>
          )}
        </div>
      )}

      {photos.length > 0 && (
        <div className="strip">
          {photos.map((p, i) => (
            <Thumb
              key={p.photo}
              photo={p}
              local={local}
              version={version}
              selected={i === sel}
              main={i === 0 && photos.length > 1}
              onClick={() => setSelected(i)}
              label={`Photo ${i + 1}`}
            />
          ))}
          <button
            type="button"
            className={`strip-add ${menu ? 'on' : ''}`}
            aria-label="Add photo"
            aria-expanded={menu}
            disabled={busy}
            onClick={() => setMenu((m) => !m)}
          >
            {busy ? <span className="spinner" /> : <Icon name="plus" />}
            <span>{photos.length !== 1 || props.optional ? 'Add' : 'Add back, label…'}</span>
          </button>
        </div>
      )}

      {menu && (
        <div className="add-menu">
          <button type="button" onClick={() => cam.current?.click()}>
            <Icon name="camera" /> Take photo
          </button>
          <button type="button" onClick={() => lib.current?.click()}>
            <Icon name="images" /> From library
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const { images } = await readClipboard();
                if (images.length) await add(images);
                else setError('No image on the clipboard. Copy a photo first.');
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <Icon name="clipboard" /> Paste image
          </button>
        </div>
      )}
      {error && (
        <div className="banner error">
          <Icon name="alert" /> {error}
        </div>
      )}
    </div>
  );
}
