import { app } from '../state/app';
import { go, useApp } from './hooks';
import { Icon } from './Icon';

export function SyncPill() {
  const { outboxSize, syncing, syncError, status } = useApp();
  if (status !== 'ready') return null;
  if (syncError)
    return (
      <button className="pill error" onClick={() => go('/settings')} title={syncError}>
        <Icon name="alert" size={14} /> {outboxSize} not synced
      </button>
    );
  if (syncing || outboxSize)
    return (
      <button className="pill busy" onClick={() => app.scheduleSync(0)}>
        <Icon name="refresh" size={14} /> Saving {outboxSize}…
      </button>
    );
  return (
    <span className="pill ok" title="Everything is saved to GitHub">
      <Icon name="check" size={14} /> Synced
    </span>
  );
}
