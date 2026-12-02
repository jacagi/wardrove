// User settings, kept in this browser's localStorage only (never committed).

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (cheaper)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest)' },
] as const;

export interface Config {
  owner: string;
  repo: string;
  token: string;
  /** Empty = use the repo's default branch. */
  branch: string;
  anthropicKey: string;
  model: string;
  /** fal.ai key for virtual try-on (CatVTON, FASHN). */
  falKey: string;
  /** Google AI Studio (Gemini API) key for whole-outfit try-on. */
  geminiKey: string;
  geminiModel: string;
}

const KEY = 'wardrove.config.v1';

function guessOwner(): string {
  // When served from <owner>.github.io, the owner is in the hostname.
  const host = globalThis.location?.hostname ?? '';
  return host.endsWith('.github.io') ? host.split('.')[0] : '';
}

export function defaultConfig(): Config {
  return {
    owner: guessOwner(),
    repo: 'wardrove-data',
    token: '',
    branch: '',
    anthropicKey: '',
    model: MODELS[0].id,
    falKey: '',
    geminiKey: '',
    geminiModel: 'gemini-3.1-flash-image',
  };
}

export function loadConfig(): Config {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultConfig(), ...(JSON.parse(raw) as Partial<Config>) };
  } catch {
    /* storage unavailable or corrupt */
  }
  return defaultConfig();
}

export function saveConfig(cfg: Config) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cfg));
  } catch {
    /* ignore */
  }
}

export const isConfigured = (c: Config) => Boolean(c.owner && c.repo && c.token);
