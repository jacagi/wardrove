import { useEffect, useRef, useState } from 'react';
import { blobScore, centroid, type Tap } from '../lib/mask';
import { liveBlob, paintOverlay, prepareSegmenter, smartCameraOn, setSmartCamera, toCanvas } from '../lib/segment';
import { app } from '../state/app';
import { CutoutEditor } from './Cutout';
import { go, useApp, useScrollLock } from './hooks';
import { Icon } from './Icon';

/** Long edge of the frames used for the live outline: small is fast, and the model works at 512px anyway. */
const LIVE_EDGE = 320;
/** At most this many outline updates per second (saves battery). */
const LIVE_FPS = 5;
/** Blob score above which the outline is trusted enough to follow it. */
const TRACK_SCORE = -0.2;
const CENTRE: Tap = { x: 0.5, y: 0.5 };

type Stage = { kind: 'live' } | { kind: 'edit'; photo: Blob; tap: Tap };

/** What this phone's camera lets a web page control (varies by phone and browser). */
interface Controls {
  torch: boolean;
  zoom?: { min: number; max: number };
}

// Not in every TypeScript DOM library yet.
type CameraCapabilities = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };
type ImageCaptureLike = { takePhoto(): Promise<Blob> };
declare const ImageCapture: { new (track: MediaStreamTrack): ImageCaptureLike } | undefined;

/**
 * In-app camera: shows a live outline of the garment it recognises and
 * follows it as the camera moves, then lets you fine-tune the cut-out. The
 * cut-out becomes the main photo and the original is kept as a second photo.
 */
export function CameraPage() {
  const { drafts } = useApp();
  useScrollLock();
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLInputElement>(null);
  const track = useRef<MediaStreamTrack>(undefined);
  const [stage, setStage] = useState<Stage>({ kind: 'live' });
  const [size, setSize] = useState<{ w: number; h: number }>();
  const [camError, setCamError] = useState<string>();
  const [model, setModel] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [cut, setCut] = useState(smartCameraOn);
  const [point, setPoint] = useState<Tap>(CENTRE);
  /** The person tapped a spot: stick to it instead of following the outline. */
  const [pinned, setPinned] = useState(false);
  const [found, setFound] = useState(false);
  const [added, setAdded] = useState(0);
  const [controls, setControls] = useState<Controls>({ torch: false });
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [flash, setFlash] = useState(0);
  const pointRef = useRef(point);
  const pinnedRef = useRef(pinned);
  useEffect(() => {
    pointRef.current = point;
    pinnedRef.current = pinned;
  }, [point, pinned]);

  // Start the camera, as sharp as the phone allows (4:3 like the iPhone camera).
  useEffect(() => {
    let stream: MediaStream | undefined;
    let alive = true;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 4032 },
            height: { ideal: 3024 },
            aspectRatio: { ideal: 4 / 3 },
          },
          audio: false,
        });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        const t = stream.getVideoTracks()[0];
        track.current = t;
        const caps = (t.getCapabilities?.() ?? {}) as CameraCapabilities;
        setControls({
          torch: caps.torch === true,
          zoom: caps.zoom && caps.zoom.max > caps.zoom.min ? { min: caps.zoom.min, max: caps.zoom.max } : undefined,
        });
        const v = video.current!;
        v.srcObject = stream;
        await v.play().catch(() => undefined);
      } catch (e) {
        const name = (e as DOMException).name;
        setCamError(
          name === 'NotAllowedError'
            ? 'Camera access was blocked. Allow it for this site in Settings → Safari → Camera, or use the iPhone camera instead.'
            : `The camera could not start (${(e as Error).message || name}).`,
        );
      }
    })();
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Load the recogniser in the background while the camera starts.
  useEffect(() => {
    if (!cut) return;
    let alive = true;
    prepareSegmenter().then(
      () => alive && setModel('ready'),
      () => alive && setModel('failed'),
    );
    return () => {
      alive = false;
    };
  }, [cut]);

  // Live outline loop. Unless a spot was tapped, the point follows the
  // garment's centre, so the outline stays on it as the camera moves.
  useEffect(() => {
    if (!cut || model !== 'ready' || stage.kind !== 'live' || !size) return;
    let alive = true;
    const frameCanvas = document.createElement('canvas');
    (async () => {
      while (alive) {
        const t0 = performance.now();
        const v = video.current;
        if (v && v.readyState >= 2) {
          try {
            const frame = toCanvas(v, v.videoWidth, v.videoHeight, LIVE_EDGE, frameCanvas);
            const tap = pointRef.current;
            const live = await liveBlob(frame, tap);
            const w = live?.w ?? frame.width;
            const h = live?.h ?? frame.height;
            const blob = live?.alpha ?? null;
            if (!alive) break;
            const c = overlay.current;
            if (c && blob) paintOverlay(c, { w, h, alpha: blob }, 0.45);
            else c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
            setFound(Boolean(blob));
            if (!pinnedRef.current) {
              const next = blob && blobScore(blob, w, h) >= TRACK_SCORE ? centroid(blob, w, h) : null;
              setPoint(next ?? CENTRE);
            }
          } catch {
            /* a dropped frame is fine */
          }
        }
        const wait = 1000 / LIVE_FPS - (performance.now() - t0);
        await new Promise((r) => setTimeout(r, Math.max(16, wait)));
      }
    })();
    return () => {
      alive = false;
    };
  }, [cut, model, stage.kind, size]);

  // The torch goes off when leaving the camera or opening the editor.
  useEffect(() => {
    const t = track.current;
    if (!t || !controls.torch) return;
    const on = torch && stage.kind === 'live';
    void t.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }).catch(() => setTorch(false));
  }, [torch, stage.kind, controls.torch]);

  const setZoomLevel = (z: number) => {
    setZoom(z);
    void track.current?.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }).catch(() => undefined);
  };

  const toggleCut = () => {
    setCut((on) => {
      setSmartCamera(!on);
      return !on;
    });
    const c = overlay.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  };

  const keep = (photos: Blob[]) => {
    // Processing and tagging continue in the background; keep shooting.
    void app.addPhotoSet(photos[0], photos.slice(1)).catch((e) => alert((e as Error).message));
    setAdded((n) => n + 1);
    setStage({ kind: 'live' });
    setPinned(false);
  };

  const gotPhoto = (photo: Blob, tap: Tap) => {
    if (cut && model !== 'failed') setStage({ kind: 'edit', photo, tap });
    else keep([photo]);
  };

  /** A full-resolution still where the browser can take one (Android), else the current video frame. */
  const grab = async (): Promise<Blob | null> => {
    const t = track.current;
    if (t && typeof ImageCapture !== 'undefined') {
      try {
        return await new ImageCapture(t).takePhoto();
      } catch {
        /* fall back to the video frame */
      }
    }
    const v = video.current;
    if (!v || !v.videoWidth) return null;
    const c = toCanvas(v, v.videoWidth, v.videoHeight, 4096);
    return new Promise((resolve) =>
      c.toBlob(
        (b) => {
          c.width = c.height = 0;
          resolve(b);
        },
        'image/jpeg',
        0.92,
      ),
    );
  };

  const shoot = async () => {
    const tap = pointRef.current;
    setFlash((n) => n + 1);
    const b = await grab();
    if (b) gotPhoto(b, tap);
  };

  const onStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPoint({
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    });
    setPinned(true);
  };

  const close = () => go('/scan', true);
  const toReview = drafts.length;
  const zoomSteps = controls.zoom ? [1, 2, 3].filter((z) => z >= controls.zoom!.min && z <= controls.zoom!.max) : [];

  return (
    <div className="camera">
      {/* The editor covers the camera, which stays mounted so the stream keeps running. */}
      {stage.kind === 'edit' && (
        <CutoutEditor
          photo={stage.photo}
          start={stage.tap}
          onDone={(cutout) => keep([cutout, stage.photo])}
          secondary={{ label: 'Keep original', onClick: () => keep([stage.photo]) }}
          onClose={() => setStage({ kind: 'live' })}
        />
      )}
      <input
        ref={fallback}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="camera-fallback-input"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) gotPhoto(f, CENTRE);
        }}
      />
      <div className="camera-top">
        <button className="icon-btn" aria-label="Close camera" onClick={close}>
          <Icon name="x" />
        </button>
        <span className="camera-top-right">
          {controls.torch && (
            <button
              className={`icon-btn camera-torch ${torch ? 'on' : ''}`}
              aria-label="Torch"
              aria-pressed={torch}
              onClick={() => setTorch((t) => !t)}
            >
              <Icon name="bolt" />
            </button>
          )}
          <button
            className={`chip camera-chip ${cut ? 'on' : ''}`}
            aria-pressed={cut}
            onClick={toggleCut}
            title="Recognise the garment and remove the background"
          >
            <Icon name="scissors" size={16} /> Cut-out {cut ? 'on' : 'off'}
          </button>
        </span>
      </div>

      <div className="camera-stage">
        {camError ? (
          <div className="camera-error">
            <Icon name="alert" size={28} />
            <p>{camError}</p>
            <button className="btn primary big" onClick={() => fallback.current?.click()}>
              <Icon name="camera" /> Use the iPhone camera
            </button>
          </div>
        ) : (
          <div
            className="camera-frame"
            style={size ? { aspectRatio: `${size.w} / ${size.h}` } : undefined}
            onClick={onStageClick}
            data-testid="camera-frame"
          >
            <video
              ref={video}
              playsInline
              muted
              autoPlay
              onLoadedMetadata={(e) => setSize({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
            />
            <canvas ref={overlay} className={cut ? '' : 'hidden'} />
            {cut && (
              <span
                className={`camera-point ${pinned ? 'pinned' : ''}`}
                style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
              />
            )}
            {flash > 0 && <span key={flash} className="camera-flash" aria-hidden />}
            {zoomSteps.length > 1 && (
              <div className="camera-zoom" role="group" aria-label="Zoom" onClick={(e) => e.stopPropagation()}>
                {zoomSteps.map((z) => (
                  <button
                    key={z}
                    className={zoom === z ? 'on' : ''}
                    aria-pressed={zoom === z}
                    onClick={() => setZoomLevel(z)}
                  >
                    {z}×
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="camera-hint" role="status">
        {camError
          ? ''
          : !cut
            ? 'Cut-out is off: photos are kept as they are.'
            : model === 'loading'
              ? 'Loading the recogniser (first time only)…'
              : model === 'failed'
                ? 'The recogniser could not load. Photos are kept as they are.'
                : pinned
                  ? 'Following the spot you tapped. Tap again to move it.'
                  : found
                    ? 'Outlined. Tap the garment if it picked the wrong thing.'
                    : 'Point at one piece of clothing, laid flat or hanging.'}
      </p>

      <div className="camera-bottom">
        <button className="camera-side" onClick={() => go('/scan')} disabled={!toReview}>
          {toReview ? (
            <>
              <strong>{toReview}</strong>
              <span>to review</span>
            </>
          ) : (
            <span>{added ? 'Saved' : ''}</span>
          )}
        </button>
        <button
          className="shutter"
          aria-label="Take photo"
          disabled={Boolean(camError) || !size}
          onClick={() => void shoot()}
        />
        <button className="camera-side" onClick={() => fallback.current?.click()} aria-label="Use the iPhone camera">
          <Icon name="camera" />
          <span>iPhone</span>
        </button>
      </div>
    </div>
  );
}
