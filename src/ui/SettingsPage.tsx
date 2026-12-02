import { useEffect, useRef, useState } from 'react';
import { MODELS, type Config } from '../lib/config';
import { GEMINI_MODELS } from '../lib/tryon/types';
import { describeGitHubError } from '../lib/github';
import { isIOS, isStandalone } from '../lib/platform';
import { clearBlobCache, loadMyPhoto, saveMyPhoto } from '../lib/local';
import { processPhoto } from '../lib/images';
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

      <ConfigForm initial={config} onSaved={() => undefined} />

      <MyPhotoCard />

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

/** The full-body photo used for virtual try-on (kept on this device only). */
function MyPhotoCard() {
  const [photo, setPhoto] = useState<Blob | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void loadMyPhoto().then((p) => setPhoto(p ?? null));
  }, []);
  const url = useBlobUrl(photo ?? undefined);

  return (
    <section className="card my-photo" aria-label="Your try-on photo">
      <h2>Your try-on photo</h2>
      <p className="hint-block">
        A full-body photo, facing the camera, in fitted clothes and good light. It stays on this phone (it is not
        saved to GitHub) and is only sent to the try-on service when you try something on.
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-testid="my-photo-input"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setBusy(true);
          try {
            const { photo: p } = await processPhoto(file);
            await saveMyPhoto(p);
            setPhoto(p);
          } catch (err) {
            alert((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <div className="my-photo-row">
        {url ? <img src={url} alt="Your try-on photo" /> : <span className="my-photo-empty"><Icon name="camera" /></span>}
        <div className="btn-row">
          <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <span className="spinner" /> : <Icon name="images" />} {photo ? 'Change photo' : 'Add photo'}
          </button>
          {photo && (
            <button
              className="btn danger"
              onClick={async () => {
                await saveMyPhoto(null);
                setPhoto(null);
              }}
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
