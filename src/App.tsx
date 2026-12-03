import { Home } from './ui/Home';
import { ItemPage } from './ui/ItemPage';
import { DraftPage, ScanPage } from './ui/ScanPages';
import { AddFromWebPage } from './ui/AddFromWeb';
import { OutfitEditorPage, OutfitsPage } from './ui/Outfits';
import { ImportPage } from './ui/ImportPage';
import { BagPage, LuggagePage } from './ui/Luggage';
import { SettingsPage, SetupPage } from './ui/SettingsPage';
import { CameraPage } from './ui/CameraPage';
import { TagsPage } from './ui/TagsPage';
import { TodayPage } from './ui/Today';
import { StatsPage } from './ui/StatsPage';
import { ReclassifyPage } from './ui/ReclassifyPage';
import { WishlistPage } from './ui/Wishlist';
import { useApp, useRoute } from './ui/hooks';

export default function App() {
  const { status } = useApp();
  const route = useRoute();

  if (status === 'unconfigured') return <SetupPage />;

  switch (route.name) {
    case 'item':
      return <ItemPage key={route.id} id={route.id} />;
    case 'scan':
      return <ScanPage />;
    case 'draft':
      return <DraftPage key={route.id} id={route.id} />;
    case 'add':
      return <AddFromWebPage key={String(route.shared)} shared={route.shared} />;
    case 'luggage':
      return <LuggagePage />;
    case 'bag':
      return <BagPage key={route.id} id={route.id} />;
    case 'import':
      return <ImportPage />;
    case 'outfits':
      return <OutfitsPage />;
    case 'outfit':
      return <OutfitEditorPage key={route.id + (route.withItem ?? '')} id={route.id} withItem={route.withItem} />;
    case 'wishlist':
      return <WishlistPage />;
    case 'wishAdd':
      return <AddFromWebPage key="wish" shared={false} wish />;
    case 'reclassify':
      return <ReclassifyPage />;
    case 'stats':
      return <StatsPage />;
    case 'worn':
      return <TodayPage />;
    case 'tags':
      return <TagsPage />;
    case 'camera':
      return <CameraPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <Home />;
  }
}
