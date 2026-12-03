import { go } from './hooks';
import { Icon } from './Icon';
import { SyncPill } from './SyncPill';

/** Main header with the Clothes / Outfits / Luggage / Worn switch. */
export function TopBar({ section, subtitle }: { section: 'clothes' | 'outfits' | 'luggage' | 'worn'; subtitle: string }) {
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
        <button
          className={section === 'luggage' ? 'on' : ''}
          aria-current={section === 'luggage' ? 'page' : undefined}
          onClick={() => section !== 'luggage' && go('/luggage', true)}
        >
          <Icon name="suitcase" size={18} /> Luggage
        </button>
        <button
          className={section === 'worn' ? 'on' : ''}
          aria-current={section === 'worn' ? 'page' : undefined}
          onClick={() => section !== 'worn' && go('/worn', true)}
        >
          <Icon name="calendar" size={18} /> Worn
        </button>
      </nav>
    </>
  );
}
