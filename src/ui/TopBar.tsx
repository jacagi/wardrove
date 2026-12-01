import { go } from './hooks';
import { Icon } from './Icon';
import { SyncPill } from './SyncPill';

/** Main header with the Clothes / Outfits switch. */
export function TopBar({ section, subtitle }: { section: 'clothes' | 'outfits'; subtitle: string }) {
  return (
    <>
      <header className="topbar">
        <div>
          <h1>Wardrove</h1>
          <div className="sub">{subtitle}</div>
        </div>
        <div className="topbar-actions">
          <SyncPill />
          <button className="icon-btn" aria-label="Settings" onClick={() => go('/settings')}>
            <Icon name="settings" />
          </button>
        </div>
      </header>
      <nav className="sections" aria-label="Sections">
        <button
          className={section === 'clothes' ? 'on' : ''}
          aria-current={section === 'clothes' ? 'page' : undefined}
          onClick={() => section !== 'clothes' && go('/', true)}
        >
          <Icon name="hanger" size={18} /> Clothes
        </button>
        <button
          className={section === 'outfits' ? 'on' : ''}
          aria-current={section === 'outfits' ? 'page' : undefined}
          onClick={() => section !== 'outfits' && go('/outfits', true)}
        >
          <Icon name="layers" size={18} /> Outfits
        </button>
      </nav>
    </>
  );
}
