export function isIOS(): boolean {
  const nav = globalThis.navigator;
  if (!nav) return false;
  // iPadOS reports itself as a Mac, but has a touch screen.
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

/** Running as an installed home-screen app (not in a browser tab). */
export function isStandalone(): boolean {
  return (
    globalThis.matchMedia?.('(display-mode: standalone)').matches === true ||
    (globalThis.navigator as Navigator & { standalone?: boolean })?.standalone === true
  );
}
