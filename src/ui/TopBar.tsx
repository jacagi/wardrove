import { go } from './hooks';
import { Icon } from './Icon';
import { SyncPill } from './SyncPill';

/** Main header with the Clothes / Outfits / Luggage / Today switch. */
export function TopBar({ section, subtitle }: { section: 'clothes' | 'outfits' | 'luggage' | 'today'; subtitle: string }) {
  return (
    <>
      <header className="topbar">
        <div>
          <h1>Wardrove</h1>
          <div className="sub">{subtitle}</div>
        </div>
        <div className="topbar-actions">
          <SyncPill />
          <button className="icon-btn" aria-label="Wishlist" onClick={() => go('/wishlist')}>
            <Icon name="gift" />
          </button>
          <button className="icon-btn" aria-label="Stats" onClick={() => go('/stats')}>
            <Icon name="chart" />
          </button>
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
          className={section === 'today' ? 'on' : ''}
          aria-current={section === 'today' ? 'page' : undefined}
          onClick={() => section !== 'today' && go('/today', true)}
        >
          <Icon name="sun" size={18} /> Today
        </button>
      </nav>
    </>
  );
}
