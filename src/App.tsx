import { Home } from './ui/Home';
import { ItemPage } from './ui/ItemPage';
import { DraftPage, ScanPage } from './ui/ScanPages';
import { SettingsPage, SetupPage } from './ui/SettingsPage';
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
    case 'settings':
      return <SettingsPage />;
    default:
      return <Home />;
  }
}
