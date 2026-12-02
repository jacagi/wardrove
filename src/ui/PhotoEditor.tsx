import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ANGLE_MAX,
  NO_EDITS,
  ZOOM_MAX,
  ZOOM_MIN,
  clamp,
  cssFilter,
  frameSize,
  isUnedited,
  renderEdits,
  transformFor,
  type Aspect,
  type Edits,
} from '../lib/photoEdit';
import { useBlobUrl, useScrollLock } from './hooks';
import { Icon } from './Icon';

const ASPECTS: { id: Aspect; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: '3:4', label: '3:4' },
  { id: '1:1', label: 'Square' },
  { id: '4:3', label: '4:3' },
];

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  neutral: number;
}) {
  const { value, neutral } = props;
  return (
    <label className="edit-slider">
      <span className="edit-slider-label">
        {props.label}
        <button
          type="button"
          className="edit-slider-value"
          aria-label={`Reset ${props.label.toLowerCase()}`}
          disabled={value === neutral}
          onClick={(e) => {
            e.preventDefault();
            props.onChange(neutral);
          }}
        >
          {props.format(value)}
        </button>
      </span>
      <input
        type="range"
        aria-label={props.label}
        min={props.min}
        max={props.max}
        step={props.step}
        value={value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signedPct = (v: number) => (v === 1 ? '0' : `${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}`);

/**
 * Full-screen photo editor: frame shape, rotate, straighten, flip, size and
 * position (drag to move, pinch or slider to resize), and light.
 */
export function PhotoEditor(props: {
  photo: Blob;
  onSave: (blob: Blob) => Promise<void> | void;
  onCancel: () => void;
}) {
  useScrollLock();
  const url = useBlobUrl(props.photo);
  const [img, setImg] = useState<HTMLImageElement>();
  const [e, setE] = useState<Edits>(NO_EDITS);
  const [tab, setTab] = useState<'frame' | 'light'>('frame');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    if (!url) return;
    let alive = true;
    const i = new Image();
    i.src = url;
    i.decode().then(
      () => alive && setImg(i),
      () => alive && setError('Could not open this photo.'),
    );
    return () => {
      alive = false;
    };
  }, [url]);

  // Size of the area the frame must fit in.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    // contentRect: the stage's size without its padding.
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const set = (patch: Partial<Edits>) => setE((prev) => ({ ...prev, ...patch }));

  const w = img?.naturalWidth ?? 1;
  const h = img?.naturalHeight ?? 1;
  const frame = frameSize(w, h, e);
  // Displayed frame: fit inside the stage.
  const d = box.w && box.h ? Math.min(box.w / frame.w, box.h / frame.h) : 0;
  const t = transformFor(w, h, frame, e);

  // ---- gestures: one finger moves, two fingers resize --------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; zoom: number } | null>(null);

  const onPointerDown = (ev: React.PointerEvent) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: e.zoom };
    }
  };
  const onPointerMove = (ev: React.PointerEvent) => {
    const prev = pointers.current.get(ev.pointerId);
    if (!prev || !d) return;
    pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.current.size >= 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const g = gesture.current;
      if (g.dist > 0) set({ zoom: clamp((g.zoom * dist) / g.dist, ZOOM_MIN, ZOOM_MAX) });
    } else if (pointers.current.size === 1) {
      const dx = (ev.clientX - prev.x) / (frame.w * d);
      const dy = (ev.clientY - prev.y) / (frame.h * d);
      setE((p) => ({ ...p, panX: clamp(p.panX + dx, -1, 1), panY: clamp(p.panY + dy, -1, 1) }));
    }
  };
  const onPointerUp = (ev: React.PointerEvent) => {
    pointers.current.delete(ev.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
  };

  const save = async () => {
    if (!img) return;
    setSaving(true);
    setError(undefined);
    try {
      await props.onSave(await renderEdits(img, w, h, e));
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    <div className="cutout photo-editor" role="dialog" aria-label="Edit photo">
      <div className="cutout-bar">
        <button className="icon-btn" aria-label="Close" onClick={props.onCancel} disabled={saving}>
          <Icon name="x" />
        </button>
        <h2>Edit photo</h2>
        <button className="btn small" onClick={() => setE(NO_EDITS)} disabled={isUnedited(e) || saving}>
          Reset
        </button>
      </div>

      <div className="cutout-stage edit-stage" ref={stage}>
        {img && d > 0 && (
          <div
            className="edit-frame"
            style={{ width: frame.w * d, height: frame.h * d }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            data-testid="edit-frame"
          >
            <img
              src={url}
              alt=""
              draggable={false}
              style={{
                width: w,
                height: h,
                filter: cssFilter(e),
                transform:
                  `translate(${t.dx * d}px, ${t.dy * d}px) rotate(${t.rotate}deg) ` +
                  `scale(${t.scaleX * d}, ${t.scaleY * d}) translate(${-w / 2}px, ${-h / 2}px)`,
              }}
            />
            {e.angle !== 0 && <div className="edit-grid" aria-hidden />}
          </div>
        )}
        {!img && !error && (
          <div className="cutout-busy">
            <span className="spinner" /> Opening…
          </div>
        )}
      </div>

      <div className="cutout-tools edit-tools">
        {error && (
          <p className="cutout-hint warn" role="status">
            {error}
          </p>
        )}
        <div className="seg two edit-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'frame'}
            className={tab === 'frame' ? 'on' : ''}
            onClick={() => setTab('frame')}
          >
            <Icon name="crop" size={16} /> Frame
          </button>
          <button
            role="tab"
            aria-selected={tab === 'light'}
            className={tab === 'light' ? 'on' : ''}
            onClick={() => setTab('light')}
          >
            <Icon name="sun" size={16} /> Light
          </button>
        </div>

        {tab === 'frame' ? (
          <div className="edit-panel" role="tabpanel" aria-label="Frame">
            <div className="edit-buttons">
              <button
                className="btn small"
                aria-label="Rotate left"
                onClick={() => set({ quarter: (e.quarter + 3) % 4, panX: 0, panY: 0 })}
              >
                <Icon name="rotate-left" size={18} />
              </button>
              <button
                className="btn small"
                aria-label="Rotate right"
                onClick={() => set({ quarter: (e.quarter + 1) % 4, panX: 0, panY: 0 })}
              >
                <Icon name="rotate-right" size={18} />
              </button>
              <button
                className={`btn small ${e.flip ? 'on' : ''}`}
                aria-label="Flip"
                aria-pressed={e.flip}
                onClick={() => set({ flip: !e.flip })}
              >
                <Icon name="flip" size={18} />
              </button>
              <button className="btn small" onClick={() => set({ panX: 0, panY: 0 })} disabled={!e.panX && !e.panY}>
                Centre
              </button>
            </div>
            <div className="seg edit-aspects" role="radiogroup" aria-label="Shape">
              {ASPECTS.map((a) => (
                <button
                  key={a.id}
                  role="radio"
                  aria-checked={e.aspect === a.id}
                  className={e.aspect === a.id ? 'on' : ''}
                  onClick={() => set({ aspect: a.id, panX: 0, panY: 0 })}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <Slider
              label="Size"
              value={e.zoom}
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={0.01}
              neutral={1}
              format={pct}
              onChange={(zoom) => set({ zoom })}
            />
            <Slider
              label="Straighten"
              value={e.angle}
              min={-ANGLE_MAX}
              max={ANGLE_MAX}
              step={0.5}
              neutral={0}
              format={(v) => `${v > 0 ? '+' : ''}${v}°`}
              onChange={(angle) => set({ angle })}
            />
            <p className="edit-hint">Drag the photo to move it, pinch to resize. Below 100% it gets a white border.</p>
          </div>
        ) : (
          <div className="edit-panel" role="tabpanel" aria-label="Light">
            <Slider
              label="Brightness"
              value={e.brightness}
              min={0.5}
              max={1.5}
              step={0.01}
              neutral={1}
              format={signedPct}
              onChange={(brightness) => set({ brightness })}
            />
            <Slider
              label="Contrast"
              value={e.contrast}
              min={0.5}
              max={1.5}
              step={0.01}
              neutral={1}
              format={signedPct}
              onChange={(contrast) => set({ contrast })}
            />
            <Slider
              label="Colour"
              value={e.saturation}
              min={0}
              max={2}
              step={0.01}
              neutral={1}
              format={signedPct}
              onChange={(saturation) => set({ saturation })}
            />
          </div>
        )}

        <div className="cutout-actions">
          <button className="btn" onClick={props.onCancel} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={!img || isUnedited(e) || saving}>
            {saving ? <span className="spinner" /> : <Icon name="check" />} Save photo
          </button>
        </div>
      </div>
    </div>
  );
}
