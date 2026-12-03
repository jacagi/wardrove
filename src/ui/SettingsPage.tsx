import { useEffect, useMemo, useRef, useState } from 'react';
import { MODELS, type Config } from '../lib/config';
import { GEMINI_MODELS } from '../lib/tryon/types';
import { ACCENTS, loadAppearance, saveAppearance, type AccentId, type Appearance } from '../lib/appearance';
import { describeGitHubError } from '../lib/github';
import { isIOS, isStandalone } from '../lib/platform';
import { MAX_POSES, clearBlobCache, loadPoses, savePoses, type Pose } from '../lib/local';
import { processPhoto } from '../lib/images';
import { setSmartCamera, smartCameraOn } from '../lib/segment';
import { tidyItem } from '../lib/vocab';
import { CURRENCIES, formatMoney, loadCurrency, saveCurrency, type Currency } from '../lib/money';
import { serializeWardrobe } from '../lib/types';
import { app } from '../state/app';
import { PageBar } from './ItemPage';
import { go, useApp, useBlobUrl } from './hooks';
import { Icon } from './Icon';

function ConfigForm({ initial, onSaved, firstRun }: { initial: Config; onSaved: () => void; firstRun?: boolean }) {
  const [c, setC] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Config>) => setC({ ...c, ...patch });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(undefined);
    try {
      const text = await app.testConfig(c);
      setMsg({ ok: true, text });
      await app.updateConfig(c);
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: describeGitHubError(err) });
    } finally {
      setBusy(false);
    }
  };

  const tokenUrl = 'https://github.com/settings/personal-access-tokens/new';

  return (
    <form className="form card" onSubmit={submit}>
      <h2>GitHub storage</h2>
      <p className="hint-block">
        Your clothes are saved as photos + <code>wardrobe.json</code> in a <b>private</b> repository. Create a{' '}
        <a href={tokenUrl} target="_blank" rel="noreferrer">
          fine-grained token
        </a>{' '}
        with <i>Only select repositories → {c.repo || 'wardrove-data'}</i> and{' '}
        <i>Repository permissions → Contents: Read and write</i>. It is stored only on this device.
      </p>
      <div className="row2">
        <label className="field">
          <span className="field-label">Owner</span>
          <input className="input" required value={c.owner} autoCapitalize="off" onChange={(e) => set({ owner: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Repository</span>
          <input className="input" required value={c.repo} autoCapitalize="off" onChange={(e) => set({ repo: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span className="field-label">GitHub token</span>
        <input
          className="input"
          required
          type="password"
          autoComplete="off"
          placeholder="github_pat_…"
          value={c.token}
          onChange={(e) => set({ token: e.target.value })}
        />
      </label>
      {!firstRun && (
        <label className="field">
          <span className="field-label">Branch <span className="hint">· empty = default branch</span></span>
          <input className="input" value={c.branch} autoCapitalize="off" onChange={(e) => set({ branch: e.target.value })} />
        </label>
      )}

      <h2>AI tagging (optional)</h2>
      <p className="hint-block">
        With an{' '}
        <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">
          Anthropic API key
        </a>
        , Claude reads each photo and fills in category, colours, material, seasons and more. The photo is
        sent from this phone straight to Anthropic. The key stays on this device.
      </p>
      <label className="field">
        <span className="field-label">Anthropic API key</span>
        <input
          className="input"
          type="password"
          autoComplete="off"
          placeholder="sk-ant-…"
          value={c.anthropicKey}
          onChange={(e) => set({ anthropicKey: e.target.value })}
        />
      </label>
      <label className="field">
        <span className="field-label">Model</span>
        <select className="input" value={c.model} onChange={(e) => set({ model: e.target.value })}>
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>

      {!firstRun && (
        <>
          <h2>Virtual try-on (optional)</h2>
          <p className="hint-block">
            See clothes on you before wearing them. Uses your own keys and is paid per image to these services:{' '}
            <a href="https://fal.ai/dashboard/keys" target="_blank" rel="noreferrer">
              fal.ai
            </a>{' '}
            (single garments) and{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Google AI Studio
            </a>{' '}
            (whole outfits). Your photo and the garment photos are sent to them. Keys stay on this device.
          </p>
          <label className="field">
            <span className="field-label">fal.ai key</span>
            <input
              className="input"
              type="password"
              autoComplete="off"
              placeholder="key-id:key-secret"
              value={c.falKey}
              onChange={(e) => set({ falKey: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">Gemini API key</span>
            <input
              className="input"
              type="password"
              autoComplete="off"
              placeholder="AIza…"
              value={c.geminiKey}
              onChange={(e) => set({ geminiKey: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">Gemini model</span>
            <select className="input" value={c.geminiModel} onChange={(e) => set({ geminiModel: e.target.value })}>
              {GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {msg && <div className={`banner ${msg.ok ? 'ok' : 'error'}`}>{msg.text}</div>}
      <button className="btn primary big" disabled={busy}>
        {busy ? <span className="spinner" /> : <Icon name="check" />} {firstRun ? 'Connect' : 'Save settings'}
      </button>
    </form>
  );
}

export function SetupPage() {
  const { config } = useApp();
  return (
    <div className="page setup">
      <div className="hero">
        <div className="logo">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={64} height={64} />
        </div>
        <h1>Wardrove</h1>
        <p>Scan your clothes with your phone and keep an organised wardrobe, stored in your own GitHub repo.</p>
      </div>
      {isIOS() && !isStandalone() && (
        <div className="banner info ios-tip">
          <Icon name="plus" />
          <span>
            <b>On iPhone, install it first:</b> tap the Share button in Safari → <b>Add to Home Screen</b>,
            then open Wardrove from your home screen and connect there. The home-screen app keeps its own
            storage, separate from Safari.
          </span>
        </div>
      )}
      <ConfigForm initial={config} firstRun onSaved={() => go('/', true)} />
    </div>
  );
}

export function SettingsPage() {
  const { config, snapshot, outboxSize, syncError, syncing, items } = useApp();
  const [cleared, setCleared] = useState(false);

  const exportJson = () => {
    const text = serializeWardrobe({ version: 1, items });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'wardrobe.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const repoUrl = `https://github.com/${config.owner}/${config.repo}`;

  return (
    <div className="page">
      <PageBar title="Settings" />

      <section className="card status-card">
        <h2>Sync</h2>
        <p>
          {syncError ? (
            <span className="text-error">{syncError}</span>
          ) : outboxSize ? (
            `${outboxSize} change${outboxSize > 1 ? 's' : ''} waiting to be saved${syncing ? ' (saving…)' : ''}.`
          ) : (
            'Everything is saved to GitHub.'
          )}
        </p>
        <div className="btn-row">
          <button className="btn" onClick={() => app.scheduleSync(0)} disabled={!outboxSize}>
            <Icon name="refresh" /> Sync now
          </button>
          <button className="btn" onClick={() => void app.reload()}>
            <Icon name="cloud" /> Reload from GitHub
          </button>
        </div>
        {snapshot && (
          <p className="hint-block">
            <a href={repoUrl} target="_blank" rel="noreferrer">
              {config.owner}/{config.repo}
            </a>{' '}
            @ {snapshot.branch} · {snapshot.headSha.slice(0, 7)} · {snapshot.wardrobe.items.length} items
          </p>
        )}
      </section>

      <AppearanceCard />

      <CameraCard />

      <MoneyCard />

      <TagsCard />

      <ConfigForm initial={config} onSaved={() => undefined} />

      <MyPhotosCard />

      <section className="card">
        <h2>Data</h2>
        <div className="btn-row">
          <button className="btn" onClick={exportJson}>
            Export wardrobe.json
          </button>
          <button
            className="btn"
            onClick={async () => {
              await clearBlobCache();
              setCleared(true);
            }}
          >
            {cleared ? 'Image cache cleared' : 'Clear image cache'}
          </button>
        </div>
        <button
          className="btn danger"
          onClick={async () => {
            if (
              !confirm(
                `Disconnect this device? ${outboxSize ? `${outboxSize} unsynced change(s) will be LOST. ` : ''}Your data on GitHub is not touched.`,
              )
            )
              return;
            await app.resetLocal();
            await app.updateConfig({ ...config, token: '', anthropicKey: '' });
            go('/', true);
          }}
        >
          Disconnect this device
        </button>
      </section>
    </div>
  );
}

/** Your full-body photos (poses) for virtual try-on, kept on this device only. */
function MyPhotosCard() {
  const [poses, setPoses] = useState<Pose[] | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void loadPoses().then(setPoses);
  }, []);
  const change = async (next: Pose[]) => {
    setPoses(next);
    await savePoses(next);
  };
  const list = poses ?? [];
  const full = list.length >= MAX_POSES;

  return (
    <section className="card my-photo" aria-label="Your try-on photos">
      <h2>Your try-on photos</h2>
      <p className="hint-block">
        Full-body photos of you in different poses, facing the camera, in fitted clothes and good light. They stay on
        this phone (they are not saved to GitHub) and are only sent to the try-on service when you try something on.
        Tap a photo to make it the default.
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="my-photo-input"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []).slice(0, MAX_POSES - list.length);
          e.target.value = '';
          if (!files.length) return;
          setBusy(true);
          try {
            const added: Pose[] = [];
            for (const file of files) {
              const { photo } = await processPhoto(file);
              added.push({ id: `pose-${Date.now()}-${added.length}`, photo });
            }
            await change([...list, ...added]);
          } catch (err) {
            alert((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <div className="poses">
        {list.map((p, i) => (
          <PoseThumb
            key={p.id}
            pose={p}
            index={i}
            onDefault={() => void change([p, ...list.filter((x) => x.id !== p.id)])}
            onRemove={() => void change(list.filter((x) => x.id !== p.id))}
          />
        ))}
        {!full && (
          <button className="pose-add" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <span className="spinner" /> : <Icon name="plus" size={22} />}
            <span>{list.length ? 'Add' : 'Add photos'}</span>
          </button>
        )}
      </div>
    </section>
  );
}

function PoseThumb(props: { pose: Pose; index: number; onDefault: () => void; onRemove: () => void }) {
  const url = useBlobUrl(props.pose.photo);
  return (
    <div className={`pose ${props.index === 0 ? 'default' : ''}`}>
      <button
        className="pose-img"
        aria-label={props.index === 0 ? `Pose ${props.index + 1} (default)` : `Make pose ${props.index + 1} the default`}
        onClick={props.onDefault}
      >
        {url && <img src={url} alt={`Your try-on photo ${props.index + 1}`} />}
        {props.index === 0 && <span className="pose-star">★</span>}
      </button>
      <button className="pose-remove" aria-label={`Remove pose ${props.index + 1}`} onClick={props.onRemove}>
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}

/** Theme, accent colour and grid size (saved on this device, applied instantly). */
function TagsCard() {
  const { items } = useApp();
  const toTidy = useMemo(() => items.filter((i) => tidyItem(i)).length, [items]);
  return (
    <section className="card" aria-label="Tags and types">
      <h2>Tags and types</h2>
      <p className="hint-block">
        Rename, merge or remove tags and garment types everywhere at once, and tidy up spelling and duplicates.
      </p>
      <div className="btn-row">
        <button className="btn" onClick={() => go('/tags')}>
          <Icon name="tag" /> Manage tags and types{toTidy ? ` · ${toTidy} to tidy` : ''}
        </button>
        <button className="btn" onClick={() => go('/reclassify')}>
          <Icon name="sparkle" /> Re-classify with Claude
        </button>
      </div>
    </section>
  );
}

function MoneyCard() {
  const [currency, setCurrency] = useState<Currency>(loadCurrency);
  return (
    <section className="card form" aria-label="Prices">
      <h2>Prices</h2>
      <label className="field">
        <span className="field-label">Currency</span>
        <select
          className="input"
          value={currency}
          onChange={(e) => {
            const c = e.target.value as Currency;
            setCurrency(c);
            saveCurrency(c);
          }}
        >
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c} ({formatMoney(9.5, c)})
            </option>
          ))}
        </select>
      </label>
      <p className="hint-block">
        Used for the price of each garment, the wardrobe value and the cost per wear in Stats. Prices are stored as plain
        numbers, so changing this doesn&rsquo;t convert them.
      </p>
    </section>
  );
}

function CameraCard() {
  const [on, setOn] = useState(smartCameraOn);
  return (
    <section className="card form" aria-label="Camera">
      <h2>Camera</h2>
      <label className="toggle">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setSmartCamera(e.target.checked);
          }}
        />
        Smart camera
      </label>
      <p className="hint-block">
        &ldquo;Take photo&rdquo; opens Wardrove&rsquo;s own camera: it outlines the piece of clothing it sees and cuts
        it out of the background. The cut-out becomes the main photo and the original is kept too. It runs on your
        phone, free and offline (about 10&nbsp;MB to download the first time). Turn it off to use the iPhone camera
        directly. Any photo can also be cut out later with &ldquo;Cut out&rdquo; on the photo.
      </p>
    </section>
  );
}

function AppearanceCard() {
  const [a, setA] = useState(loadAppearance);
  const change = (patch: Partial<Appearance>) => {
    const next = { ...a, ...patch };
    setA(next);
    saveAppearance(next);
  };
  return (
    <section className="card form appearance" aria-label="Appearance">
      <h2>Appearance</h2>
      <div className="field" role="group" aria-label="Theme">
        <span className="field-label">Theme</span>
        <div className="seg three">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button key={t} className={a.theme === t ? 'on' : ''} aria-pressed={a.theme === t} onClick={() => change({ theme: t })}>
              {t === 'system' ? 'Automatic' : t === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
        {a.theme === 'system' && <span className="hint-block">Follows your phone&rsquo;s light/dark setting.</span>}
      </div>
      <div className="field" role="radiogroup" aria-label="Accent colour">
        <span className="field-label">Accent colour</span>
        <div className="accents">
          {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
            <button
              key={id}
              role="radio"
              aria-checked={a.accent === id}
              aria-label={ACCENTS[id].label}
              title={ACCENTS[id].label}
              className="accent-swatch"
              style={{ background: ACCENTS[id].light }}
              onClick={() => change({ accent: id })}
            >
              {a.accent === id && <Icon name="check" size={18} />}
            </button>
          ))}
        </div>
      </div>
      <div className="field" role="group" aria-label="Grid size">
        <span className="field-label">Wardrobe grid</span>
        <div className="seg two">
          {(['comfortable', 'compact'] as const).map((g) => (
            <button key={g} className={a.grid === g ? 'on' : ''} aria-pressed={a.grid === g} onClick={() => change({ grid: g })}>
              {g === 'comfortable' ? 'Comfortable' : 'Compact'}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
