import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App.tsx';
import { app } from './state/app';
import { startAppearance } from './lib/appearance';
import { isNativeApp } from './lib/native';

startAppearance();
// The iPhone app ships its files inside the app: no service worker there.
if (!isNativeApp()) registerSW({ immediate: true });
void app.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
