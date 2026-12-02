import { useEffect, useState } from 'react';
import { loadPoses, type Pose } from '../lib/local';
import { ENGINES, TryOnError, type EngineId } from '../lib/tryon/types';
import type { Item, Outfit } from '../lib/types';
import { app } from '../state/app';
import { go, useApp, useBlobUrl } from './hooks';
import { Icon } from './Icon';

/** Where a result can be saved. */
export type TryOnTarget = { kind: 'item'; item: Item } | { kind: 'outfit'; outfit: Outfit };

async function photoBlob(item: Item): Promise<Blob> {
  const url = await app.imageUrl(item.photo);
  if (!url) throw new TryOnError(`The photo of “${item.name}” is not available (offline?).`);
  return (await fetch(url)).blob();
}

const POSE_KEY = 'wardrove.tryonPose';

function PoseButton(props: { pose: Pose; index: number; on: boolean; onClick: () => void }) {
  const url = useBlobUrl(props.pose.photo);
  return (
    <button
      className={`pose-img ${props.on ? 'on' : ''}`}
      aria-label={`Pose ${props.index + 1}`}
      aria-pressed={props.on}
      onClick={props.onClick}
    >
      {url && <img src={url} alt="" />}
    </button>
  );
}

/** Full-screen "try it on" panel for one garment or a whole outfit. */
export function TryOnPanel(props: { items: Item[]; target: TryOnTarget; onClose: () => void }) {
  const { config } = useApp();
  const [poses, setPoses] = useState<Pose[] | undefined>(undefined);
  const [poseId, setPoseId] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(POSE_KEY) ?? undefined;
    } catch {
      return undefined;
    }
  });
  const pose = poses?.find((p) => p.id === poseId) ?? poses?.[0];
  // undefined while loading, null when you have no photo yet.
  const me = poses === undefined ? undefined : (pose?.photo ?? null);
  const choosePose = (id: string) => {
    setPoseId(id);
    setShowBefore(true);
    try {
      localStorage.setItem(POSE_KEY, id);
    } catch {
      /* ignore */
    }
  };
  const hasKey = (id: EngineId) => (ENGINES.find((e) => e.id === id)!.provider === 'fal' ? !!config.falKey : !!config.geminiKey);
  const [engine, setEngine] = useState<EngineId>(() => {
    const prefer: EngineId[] = props.items.length > 1 ? ['gemini', 'bria', 'fashn'] : ['bria', 'fashn', 'gemini'];
    return prefer.find(hasKey) ?? prefer[0];
  });
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ image: Blob; skipped: Item[] }>();
  const [showBefore, setShowBefore] = useState(false);
  const [saved, setSaved] = useState(false);
  const meUrl = useBlobUrl(me ?? undefined);
  const resultUrl = useBlobUrl(result?.image);

  useEffect(() => {
    void loadPoses().then(setPoses);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const run = async () => {
    if (!me) return;
    setError(undefined);
    setResult(undefined);
    setSaved(false);
    setShowBefore(false);
    setStatus('Getting the photos…');
    try {
      const garments = await Promise.all(props.items.map(async (item) => ({ item, image: await photoBlob(item) })));
      const { runTryOn } = await import('../lib/tryon/engines');
      const r = await runTryOn(
        engine,
        { person: me, garments },
        { fal: config.falKey, gemini: config.geminiKey, geminiModel: config.geminiModel },
        setStatus,
      );
      setResult({ image: r.image, skipped: r.skipped.map((g) => g.item) });
    } catch (e) {
      setError(e instanceof TryOnError ? e.message : `Something went wrong: ${(e as Error).message}`);
    } finally {
      setStatus(undefined);
    }
  };

  const save = async () => {
    if (!result) return;
    const t = props.target;
    const id = t.kind === 'item' ? t.item.id : t.outfit.id;
    const { refs, files } = await app.preparePhotos(id, [result.image]);
    if (t.kind === 'item') {
      // Kept as an extra photo of the garment (the main photo stays as it is).
      const latest = app.getState().items.find((i) => i.id === id) ?? t.item;
      await app.saveItem({ ...latest, extraPhotos: [...latest.extraPhotos, ...refs] }, files);
    } else {
      // First photo of the outfit, so the outfit card shows it.
      const latest = app.getState().outfits.find((o) => o.id === id) ?? t.outfit;
      await app.saveOutfit({ ...latest, photos: [...refs, ...latest.photos] }, files);
    }
    setSaved(true);
  };

  const share = async () => {
    if (!result) return;
    const file = new File([result.image], 'try-on.jpg', { type: result.image.type || 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => undefined);
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = 'try-on.jpg';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };

  const title =
    props.target.kind === 'outfit'
      ? `Try on ${props.target.outfit.name || 'this outfit'}`
      : `Try on ${props.items[0]?.name ?? ''}`;
  const current = ENGINES.find((e) => e.id === engine)!;

  return (
    <div className="picker tryon" role="dialog" aria-label="Try on">
      <header className="picker-bar">
        <button className="link" onClick={props.onClose}>
          Close
        </button>
        <h1>{title}</h1>
        <span />
      </header>
      <div className="picker-body">
        {me === null ? (
          <div className="empty">
            <div className="empty-art">
              <Icon name="camera" size={36} />
            </div>
            <h2>Add a photo of yourself</h2>
            <p>Try-on needs a full-body photo of you (add a few poses if you like). It stays on this phone.</p>
            <button className="btn primary big" onClick={() => go('/settings')}>
              Open Settings
            </button>
          </div>
        ) : (
          <>
            <div className="tryon-stage">
              {resultUrl && !showBefore ? (
                <img src={resultUrl} alt="You wearing it" />
              ) : meUrl ? (
                <img src={meUrl} alt="Your photo" className={status ? 'working' : ''} />
              ) : (
                <span className="skeleton fill" />
              )}
              {status && (
                <div className="tryon-status" role="status">
                  <span className="spinner" /> {status}
                </div>
              )}
              {result && (
                <button className="photo-tool tryon-toggle" onClick={() => setShowBefore(!showBefore)}>
                  {showBefore ? 'Show result' : 'Show before'}
                </button>
              )}
            </div>

            {poses && poses.length > 1 && (
              <div className="tryon-poses" role="group" aria-label="Pose">
                {poses.map((p, i) => (
                  <PoseButton key={p.id} pose={p} index={i} on={p.id === pose?.id} onClick={() => choosePose(p.id)} />
                ))}
              </div>
            )}

            {error && (
              <div className="banner error" role="alert">
                <Icon name="alert" /> {error}
              </div>
            )}
            {result && result.skipped.length > 0 && (
              <div className="banner warn">
                Not included: {result.skipped.map((i) => i.name).join(', ')}.
              </div>
            )}

            {result ? (
              <div className="btn-row tryon-actions">
                <button className="btn primary" disabled={saved} onClick={() => void save()}>
                  <Icon name="check" />{' '}
                  {saved ? 'Saved' : props.target.kind === 'item' ? 'Save to its photos' : 'Save to the outfit'}
                </button>
                <button className="btn" onClick={() => void share()}>
                  <Icon name="external" /> Share
                </button>
                <button className="btn" onClick={() => void run()}>
                  <Icon name="refresh" /> Try again
                </button>
              </div>
            ) : (
              <>
                <div className="field-label">How</div>
                <div className="engines" role="radiogroup" aria-label="Try-on service">
                  {ENGINES.map((e) => (
                    <button
                      key={e.id}
                      role="radio"
                      aria-checked={engine === e.id}
                      className={`engine ${engine === e.id ? 'on' : ''}`}
                      disabled={!!status}
                      onClick={() => setEngine(e.id)}
                    >
                      <b>{e.label}</b>
                      <span>{e.description}</span>
                      <span className="engine-price">
                        {hasKey(e.id) ? e.price : `Needs your ${e.provider === 'fal' ? 'fal.ai' : 'Gemini'} key`}
                      </span>
                    </button>
                  ))}
                </div>
                {props.items.length > current.maxGarments && (
                  <p className="hint-block">
                    This one takes up to {current.maxGarments} pieces; the rest will be left out.
                  </p>
                )}
                {hasKey(engine) ? (
                  <button className="btn primary big" disabled={!me || !!status} onClick={() => void run()}>
                    <Icon name="sparkle" /> Try it on
                  </button>
                ) : (
                  <button className="btn big" onClick={() => go('/settings')}>
                    Add your {current.provider === 'fal' ? 'fal.ai' : 'Gemini'} key in Settings
                  </button>
                )}
                <p className="hint-block">
                  Your photo and the garment photos are sent to {current.provider === 'fal' ? 'fal.ai' : 'Google'} for
                  this. The service charges your account.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
