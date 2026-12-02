import { useEffect, useRef, useState } from 'react';
import type { CutMode, Mask, Tap } from '../lib/mask';
import { applyTap, blobToCanvas, firstGuess, paintOverlay, renderCutout, toCanvas, WORK_EDGE } from '../lib/segment';
import { useBlobUrl, useScrollLock } from './hooks';
import { Icon } from './Icon';

const MODES: { id: CutMode; label: string; icon: string; hint: string }[] = [
  { id: 'select', label: 'Pick', icon: 'target', hint: 'Tap the piece of clothing to cut out.' },
  { id: 'add', label: 'Add', icon: 'plus', hint: 'Tap a part that is missing (a sleeve, a strap…).' },
  { id: 'erase', label: 'Remove', icon: 'minus', hint: 'Tap something that should not be there.' },
];

const MAX_UNDO = 12;

/**
 * Full-screen editor that cuts a garment out of a photo, on the phone.
 * It starts with a guess (the object under `start`, or the centre); taps
 * pick a different object, add a missing part, or remove a stray one.
 */
export function CutoutEditor(props: {
  photo: Blob;
  start?: Tap;
  onDone: (cutout: Blob) => Promise<void> | void;
  /** The other way out, e.g. "Keep original" or "Cancel". */
  secondary: { label: string; onClick: () => void };
  onClose?: () => void;
}) {
  const { photo, start } = props;
  useScrollLock();
  const url = useBlobUrl(photo);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [full, setFull] = useState<HTMLCanvasElement>();
  const work = useRef<HTMLCanvasElement>(undefined);
  const [mask, setMask] = useState<Mask | null>(null);
  const [history, setHistory] = useState<(Mask | null)[]>([]);
  const [mode, setMode] = useState<CutMode>('select');
  const [busy, setBusy] = useState<string>('Loading the recogniser…');
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<Blob>();
  const previewUrl = useBlobUrl(preview);
  const [saving, setSaving] = useState(false);

  const tap = async (t: Tap, how: CutMode, current: Mask | null) => {
    setBusy(current ? 'Working…' : 'Finding the garment…');
    setError(undefined);
    try {
      const next = await applyTap(work.current!, current, t, how);
      if (!next) {
        setError(
          how === 'erase' ? 'Nothing to remove there.' : 'Could not find anything there. Tap right on the garment.',
        );
        return;
      }
      setHistory((h) => [...h.slice(-MAX_UNDO + 1), current]);
      setMask(next);
      setPreview(undefined);
      // After the first pick, the next tap most likely fixes a detail.
      if (how === 'select' && current) setMode('add');
    } catch (e) {
      setError(`The recogniser failed: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  // Decode the photo, then make the first guess.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const c = await blobToCanvas(photo);
        if (!alive) return;
        work.current = toCanvas(c, c.width, c.height, WORK_EDGE);
        setFull(c);
        const first = (await firstGuess(work.current, start ?? { x: 0.5, y: 0.5 }))?.mask ?? null;
        if (!alive) return;
        setMask(first);
        if (!first) setError('Could not find the garment. Tap right on it.');
      } catch (e) {
        if (alive) setError(`Could not start the recogniser: ${(e as Error).message}`);
      } finally {
        if (alive) setBusy('');
      }
    })();
    return () => {
      alive = false;
    };
  }, [photo, start]);

  useEffect(() => {
    const c = overlay.current;
    if (!c) return;
    if (mask) paintOverlay(c, mask);
    else c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }, [mask]);

  const onStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (busy || !work.current || preview) return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    void tap(t, mask ? mode : 'select', mask);
  };

  const undo = () => {
    if (!history.length) return;
    setMask(history[history.length - 1]);
    setPreview(undefined);
    setHistory((h) => h.slice(0, -1));
  };

  const showPreview = async () => {
    if (preview) return setPreview(undefined);
    if (!full || !mask) return;
    try {
      setPreview(await renderCutout(full, mask));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const done = async () => {
    if (!full || !mask) return;
    setSaving(true);
    try {
      await props.onDone(preview ?? (await renderCutout(full, mask)));
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const hint = !mask ? MODES[0].hint : MODES.find((m) => m.id === mode)!.hint;

  return (
    <div className="cutout" role="dialog" aria-label="Cut out the garment">
      <div className="cutout-bar">
        <button
          className="icon-btn"
          aria-label="Close"
          onClick={props.onClose ?? props.secondary.onClick}
          disabled={saving}
        >
          <Icon name="x" />
        </button>
        <h2>Cut out</h2>
        <button className="icon-btn" aria-label="Undo" onClick={undo} disabled={!history.length || Boolean(busy)}>
          <Icon name="undo" />
        </button>
      </div>

      <div className="cutout-stage">
        {preview ? (
          <img className="cutout-preview" src={previewUrl} alt="Cut-out preview" data-testid="cutout-preview" />
        ) : (
          full && (
            <div
              className="cutout-frame"
              style={{ aspectRatio: `${full.width} / ${full.height}` }}
              onClick={onStageClick}
              data-testid="cutout-frame"
            >
              {url && <img src={url} alt="" draggable={false} />}
              <canvas ref={overlay} />
            </div>
          )
        )}
        {busy && (
          <div className="cutout-busy">
            <span className="spinner" /> {busy}
          </div>
        )}
      </div>

      <div className="cutout-tools">
        {error ? (
          <p className="cutout-hint warn" role="status">
            {error}
          </p>
        ) : (
          <p className="cutout-hint">{preview ? 'This is what will be saved.' : hint}</p>
        )}
        <div className="cutout-row">
          <div className="seg three cutout-modes" role="radiogroup" aria-label="Tap to">
            {MODES.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={mode === m.id}
                className={mode === m.id ? 'on' : ''}
                disabled={!mask || Boolean(preview)}
                onClick={() => setMode(m.id)}
              >
                <Icon name={m.icon} size={16} /> {m.label}
              </button>
            ))}
          </div>
          <button
            className={`btn small ${preview ? 'on' : ''}`}
            aria-pressed={Boolean(preview)}
            disabled={!mask || Boolean(busy)}
            onClick={() => void showPreview()}
          >
            <Icon name="eye" size={16} /> Preview
          </button>
        </div>
        <div className="cutout-actions">
          <button className="btn" onClick={props.secondary.onClick} disabled={saving}>
            {props.secondary.label}
          </button>
          <button className="btn primary" onClick={() => void done()} disabled={!mask || Boolean(busy) || saving}>
            {saving ? <span className="spinner" /> : <Icon name="scissors" />} Use cut-out
          </button>
        </div>
      </div>
    </div>
  );
}
