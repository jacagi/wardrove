// Render public/icon.svg into the PNG icons the PWA manifest needs.
// Usage: node scripts/make-icons.cjs  (needs Playwright + Chromium)
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const path = require('node:path');

(async () => {
  const pub = path.join(__dirname, '..', 'public');
  const svg = readFileSync(path.join(pub, 'icon.svg'), 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, size, rounded] of [
    ['icon-192.png', 192, true],
    ['icon-512.png', 512, false], // also used as maskable: full square
    ['apple-touch-icon.png', 180, false], // iOS rounds corners itself
  ]) {
    const body = rounded ? svg : svg.replace(/rx="\d+"/, 'rx="0"');
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${body}`,
    );
    await page.screenshot({ path: path.join(pub, name), omitBackground: true });
  }
  await browser.close();
})();
