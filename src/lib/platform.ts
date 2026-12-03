import { isNativeApp } from './native';

export function isIOS(): boolean {
  const nav = globalThis.navigator;
  if (!nav) return false;
  // iPadOS reports itself as a Mac, but has a touch screen.
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

/** Running as an installed app: home-screen web app, or the native iPhone app. */
export function isStandalone(): boolean {
  return (
    isNativeApp() ||
    globalThis.matchMedia?.('(display-mode: standalone)').matches === true ||
    (globalThis.navigator as Navigator & { standalone?: boolean })?.standalone === true
  );
}
