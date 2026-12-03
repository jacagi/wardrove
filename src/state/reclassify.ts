// Re-classifying many garments with Claude in the background. Results stay
// here (in memory) while you move around the app, until you apply or dismiss
// them. Three requests at a time.
import { useSyncExternalStore } from 'react';
import type { TagResult } from '../lib/tagger';
import { app } from './app';

export interface RetagJob {
  id: string;
  /** applied / dismissed: reviewed, kept for the count. */
  status: 'waiting' | 'running' | 'done' | 'error' | 'applied' | 'dismissed';
  result?: TagResult;
  error?: string;
}

interface RetagState {
  jobs: RetagJob[];
  /** Working through the queue (false after Stop, or before starting). */
  active: boolean;
}

const CONCURRENCY = 3;
let state: RetagState = { jobs: [], active: false };
const listeners = new Set<() => void>();
let controller: AbortController | undefined;

const emit = () => listeners.forEach((l) => l());
const set = (jobs: RetagJob[], active = state.active) => {
  state = { jobs, active };
  emit();
};
const patch = (id: string, p: Partial<RetagJob>) => set(state.jobs.map((j) => (j.id === id ? { ...j, ...p } : j)));

function pump() {
  if (!state.active) return;
  const running = state.jobs.filter((j) => j.status === 'running').length;
  for (const job of state.jobs.filter((j) => j.status === 'waiting').slice(0, CONCURRENCY - running)) {
    const item = app.getState().items.find((i) => i.id === job.id);
    if (!item) {
      patch(job.id, { status: 'error', error: 'No longer in the wardrobe.' });
      continue;
    }
    patch(job.id, { status: 'running' });
    const signal = controller?.signal;
    app
      .reclassify(item, signal)
      .then(async (result) => patch(job.id, { status: 'done', result }))
      .catch(async (e) => {
        if (signal?.aborted) return patch(job.id, { status: 'waiting' });
        const { describeTagError } = await import('../lib/tagger');
        patch(job.id, { status: 'error', error: describeTagError(e) });
      })
      .finally(() => !signal?.aborted && pump());
  }
}

export const retag = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getState: () => state,
  /** Queue garments (already queued ones are left as they are). */
  start(ids: string[]) {
    controller ??= new AbortController();
    const have = new Set(state.jobs.map((j) => j.id));
    set(
      [
        ...state.jobs.map((j) =>
          ids.includes(j.id) && j.status === 'error' ? { ...j, status: 'waiting' as const } : j,
        ),
        ...ids.filter((id) => !have.has(id)).map((id) => ({ id, status: 'waiting' as const })),
      ],
      true,
    );
    pump();
  },
  /** Stop: requests in flight are cancelled, nothing is lost. */
  stop() {
    controller?.abort();
    controller = undefined;
    set(
      state.jobs.map((j) => (j.status === 'running' ? { ...j, status: 'waiting' } : j)),
      false,
    );
  },
  /** Mark reviewed suggestions (they leave the list but still count as done). */
  mark(ids: string[], status: 'applied' | 'dismissed') {
    set(state.jobs.map((j) => (ids.includes(j.id) ? { ...j, status } : j)));
  },
  clear() {
    this.stop();
    set([]);
  },
};

export function useRetag(): RetagState {
  return useSyncExternalStore(retag.subscribe, retag.getState);
}
