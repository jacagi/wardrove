// End-to-end test of the built app in a phone-sized Chromium, with GitHub and
// the Anthropic API replaced by in-memory fakes.
//
//   npm run build && node test/e2e.cjs [screenshotDir]
//
// Needs Playwright + Chromium available to require('playwright').
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { FakeGitHub } = require('./fake-github.cjs');

const ROOT = path.join(__dirname, '..');
const PORT = 4179;
const BASE = `http://localhost:${PORT}/wardrove/`;
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const TAGS = {
  navy: { name: 'Navy crew-neck t-shirt', category: 'top', subcategory: 't-shirt', colors: ['navy'] },
  red: { name: 'Red wool jumper', category: 'top', subcategory: 'jumper', colors: ['red', 'cream'] },
  green: { name: 'Olive chinos', category: 'bottom', subcategory: 'chinos', colors: ['olive'] },
  teal: { name: 'Teal linen shirt', category: 'top', subcategory: 'shirt', colors: ['teal'] },
};

/** Insert an EXIF APP1 segment with the given orientation, like an iPhone photo. */
function withExifOrientation(jpeg, orientation) {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, // "MM", 42, IFD at offset 8
    0, 1, // one entry
    0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, // Orientation, SHORT, 1
    0, 0, 0, 0, // no next IFD
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const len = Buffer.alloc(2);
  len.writeUInt16BE(payload.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, payload, jpeg.subarray(2)]);
}

/** Width/height from a JPEG's SOF marker. */
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error('no SOF');
}

async function waitFor(cond, what, ms = 15000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function cors(req) {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
    'access-control-expose-headers': '*',
  };
}

async function main() {
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: 'pipe',
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('Local') && resolve());
    server.on('exit', (c) => reject(new Error(`preview exited ${c}`)));
    setTimeout(() => reject(new Error('preview did not start')), 20000);
  });

  const gh = new FakeGitHub({ owner: 'me', repo: 'wardrove-data', token: 'github_pat_test', empty: true });
  const claudeCalls = [];
  const proxied = [];
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  });

  // Make simple "garment photos" to upload.
  const art = await ctx.newPage();
  const photo = async (color) => {
    await art.setViewportSize({ width: 600, height: 800 });
    await art.setContent(`<body style="margin:0;background:#eee;display:grid;place-items:center;height:100vh">
      <div style="width:360px;height:420px;background:${color};clip-path:polygon(25% 0,75% 0,100% 18%,85% 30%,80% 100%,20% 100%,15% 30%,0 18%)"></div></body>`);
    return art.screenshot({ type: 'jpeg' });
  };
  const images = {
    navy: await photo('#1f2a4d'),
    red: await photo('#c8312f'),
    green: await photo('#6b6b2e'),
    teal: await photo('#1f8a8a'),
  };
  await art.close();

  async function installRoutes(c) {
    await c.route('https://api.github.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(req) });
      const { status, body } = gh.handle(req.method(), req.url(), req.headers(), req.postData());
      await route.fulfill({ status, headers: { ...cors(req), 'content-type': 'application/json' }, body: JSON.stringify(body) });
    });

    await c.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(req) });
      const body = JSON.parse(req.postData());
      claudeCalls.push({ headers: await req.allHeaders(), body });
      const img = body.messages[0].content.find((c) => c.type === 'image');
      const b64 = img.source.data;
      // Pick the fake answer by sampling the uploaded image's colour on the server side.
      const which = await guessColor(b64);
      const t = TAGS[which];
      const answer = {
        is_garment: true,
        pattern: 'solid',
        material: which === 'red' ? 'wool' : 'cotton',
        brand: '',
        fit: 'regular',
        seasons: which === 'red' ? ['autumn', 'winter'] : ['spring', 'summer'],
        occasions: ['casual'],
        formality: 2,
        warmth: which === 'red' ? 4 : 2,
        tags: ['basic'],
        ...t,
      };
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({
        status: 200,
        headers: { ...cors(req), 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'msg_test',
          type: 'message',
          role: 'assistant',
          model: body.model,
          content: [{ type: 'text', text: JSON.stringify(answer) }],
          stop_reason: 'end_turn',
          stop_sequence: null,
          usage: { input_tokens: 1000, output_tokens: 120 },
        }),
      });
    });

    // A shop image CDN that allows downloads (CORS) and one that does not.
    await c.route('https://cdn.shop.example/**', (route) =>
      route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'image/jpeg' }, body: images.teal }),
    );
    // Playwright-fulfilled responses skip the browser's CORS check, so simulate the
    // block the way the page experiences it: the request fails.
    await c.route('https://locked.shop.example/**', (route) => route.abort('accessdenied'));
    await c.route('https://dead.shop.example/**', (route) => route.abort('accessdenied'));
    // The public image proxy used as a fallback (dead.shop.example fails there too).
    await c.route('https://wsrv.nl/**', (route) => {
      const target = new URL(route.request().url()).searchParams.get('url') || '';
      proxied.push(target);
      if (target.includes('dead.shop.example')) return route.abort('failed');
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'image/jpeg' },
        body: images.teal,
      });
    });
  }
  await installRoutes(ctx);

  // Decode the JPEG in a helper page and look at the centre pixel.
  const helper = await browser.newPage();
  async function guessColor(b64) {
    const [r, g, b] = await helper.evaluate(async (data) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const x = c.getContext('2d');
      x.drawImage(bmp, 0, 0);
      return Array.from(x.getImageData(bmp.width / 2, bmp.height / 2, 1, 1).data);
    }, b64);
    if (r > 150) return 'red';
    if (g > 100 && b > 100) return 'teal';
    if (g > b) return 'green';
    return 'navy';
  }

  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message + '\n' + e.stack));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: false });
  const synced = () => page.getByText('Synced').waitFor({ timeout: 15000 });

  // 1. First run: setup screen.
  await page.goto(BASE);
  await page.getByRole('heading', { name: 'Wardrove' }).waitFor();
  await shot('01-setup');
  await page.getByLabel('Owner').fill('me');
  assert.equal(await page.getByLabel('Repository').inputValue(), 'wardrove-data');
  await page.getByLabel('GitHub token').fill('github_pat_test');
  await page.getByLabel('Anthropic API key').fill('sk-ant-test');
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByText('Scan your first garment').waitFor();
  assert.ok(gh.readFile('README.md'), 'data repo initialised');
  await shot('02-empty');

  // 2. Take a photo -> review screen filled by Claude.
  await page.getByTestId('camera-input').setInputFiles({ name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: images.navy });
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  assert.equal(await page.getByLabel('Name').inputValue(), 'Navy crew-neck t-shirt');
  assert.equal(await page.getByLabel('Material').inputValue(), 'cotton');
  await shot('03-review');
  const call = claudeCalls[0];
  assert.ok(
    call.headers['x-api-key'] === 'sk-ant-test' || call.headers.authorization === 'Bearer sk-ant-test',
    'API key sent',
  );
  assert.equal(call.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(call.body.model, 'claude-opus-5-5');
  assert.equal(call.body.fallbacks, 'default');
  assert.match(call.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(call.body.output_config.format.type, 'json_schema');
  assert.equal(call.body.output_config.effort, 'low');

  // Add a second photo (e.g. the label): Claude re-analyses with both photos.
  await page.getByRole('button', { name: 'Add photo' }).click();
  await page.getByTestId('add-photo-library').setInputFiles({ name: 'label.jpg', mimeType: 'image/jpeg', buffer: images.red });
  await page.getByRole('button', { name: 'Photo 2' }).waitFor();
  await page.waitForFunction(() => document.body.innerText.includes('Tagged by Claude'));
  await waitFor(() => claudeCalls.length === 2, 'second Claude call');
  const multi = claudeCalls[1].body.messages[0].content;
  assert.equal(multi.filter((c) => c.type === 'image').length, 2, 'both photos sent to Claude');
  assert.match(multi.find((c) => c.type === 'text').text, /SAME single item/);
  await page.getByText('Tagged by Claude').waitFor();
  await page.getByRole('button', { name: 'Photo 1' }).click();

  // Tags: remove the suggested one, add one by typing, one from suggestions.
  await page.getByRole('button', { name: 'Remove tag basic' }).click();
  await page.getByLabel('New tag').fill('Gift');
  await page.getByLabel('New tag').press('Enter');
  await page.getByRole('button', { name: '+ minimal' }).click();
  await page.getByRole('button', { name: 'Remove tag gift' }).waitFor();
  await page.getByRole('group', { name: 'Tags' }).scrollIntoViewIfNeeded();
  await shot('03c-tags');
  await page.getByRole('button', { name: 'Photo 1' }).scrollIntoViewIfNeeded();
  await shot('03d-gallery');

  // Edit a field by hand, then save & scan next.
  await page.getByRole('button', { name: 'Autumn' }).click();
  page.once('filechooser', () => {}); // the camera opens; we cancel it
  await page.getByRole('button', { name: /Save & scan next/ }).click();
  await page.getByRole('heading', { name: 'Saved' }).waitFor();
  await page.getByRole('button', { name: 'Back to wardrobe' }).click();
  await page.getByText('Navy crew-neck t-shirt').waitFor();
  await synced();
  let w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.length, 1);
  assert.deepEqual(w.items[0].seasons, ['spring', 'summer', 'autumn']);
  assert.equal(w.items[0].needsReview, false);
  assert.ok(gh.readFile(w.items[0].photo), 'photo committed');
  assert.ok(gh.readFile(w.items[0].thumb), 'thumb committed');
  assert.match(gh.log()[0], /^Add Navy crew-neck t-shirt/);
  assert.deepEqual(w.items[0].tags, ['gift', 'minimal']);
  assert.equal(w.items[0].extraPhotos.length, 1);
  assert.ok(gh.readFile(w.items[0].extraPhotos[0].photo), 'second photo committed');
  assert.ok(gh.readFile(w.items[0].extraPhotos[0].thumb), 'second thumb committed');

  // 3. Bulk add from the gallery and "Save all".
  await page.getByTestId('gallery-input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: images.red },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: images.green },
  ]);
  await page.getByRole('heading', { name: /To review \(2\)/ }).waitFor();
  await page.getByText('Olive chinos').waitFor({ timeout: 15000 });
  await page.getByText('Red wool jumper').waitFor({ timeout: 15000 });
  await shot('04-scan-list');
  await page.getByRole('button', { name: /Save all/ }).click();
  await page.getByText('3 items').waitFor();
  await synced();
  await shot('05-grid');
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.length, 3);
  assert.equal(w.items.filter((i) => i.needsReview).length, 2, 'bulk-saved items are flagged for review');
  assert.match(gh.log()[0], /^Add (Red wool jumper, Olive chinos|Olive chinos, Red wool jumper)$/);

  // 4. Filter by category.
  await page.getByRole('button', { name: /^Bottoms/ }).click();
  await page.getByText('Olive chinos').waitFor();
  assert.equal(await page.getByText('Red wool jumper').count(), 0);
  await page.getByRole('button', { name: /^All/ }).click();

  // 5. Open an item, review and edit it.
  await page.getByText('Red wool jumper').click();
  await page.getByText('Details suggested by Claude').waitFor();
  await page.getByLabel('Name').fill('Red merino jumper');
  await shot('06-item');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Red merino jumper').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const jumper = w.items.find((i) => i.name === 'Red merino jumper');
  assert.ok(jumper && jumper.needsReview === false);

  // 6. Another device changes the repo; reload picks it up.
  gh.seed({ 'wardrobe.json': JSON.stringify({ version: 1, items: [...w.items, { id: 'ext', name: 'Added elsewhere', category: 'shoes', createdAt: '2020-01-01T00:00:00Z' }] }) }, 'from laptop');
  await page.reload();
  await page.getByText('4 items').waitFor({ timeout: 15000 });
  await page.getByText('Added elsewhere').waitFor();

  // 7. Delete an item.
  page.once('dialog', (d) => d.accept());
  await page.getByText('Added elsewhere').click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByText('3 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.length, 3);

  // 8. Offline save is queued and synced later.
  await ctx.setOffline(true);
  await page.getByText('Olive chinos').click();
  await page.getByRole('button', { name: 'Winter' }).click();
  await page.getByRole('button', { name: /Save changes|Looks good/ }).click();
  await page.getByText(/not synced|Saving/).waitFor();
  await shot('07-offline');
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.ok(w.items.find((i) => i.name === 'Olive chinos').seasons.includes('winter'));

  await page.goto(BASE + '#/settings');
  await page.getByText('Everything is saved to GitHub.').waitFor();
  await shot('08-settings');

  // 9. Add from a shop website: product link + image pasted from the clipboard.
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${PORT}` });
  await page.goto(BASE);
  await page.getByText('3 items').waitFor();
  await page.getByRole('button', { name: 'More ways to add' }).click();
  await shot('10-add-menu');
  await page.getByRole('menuitem', { name: /shop website/ }).click();
  await page.getByRole('heading', { name: 'Add from the web' }).waitFor();
  const shopLink = 'https://shop.example/en/men/teal-linen-shirt-p0123.html';
  await page.getByLabel('Product link').fill(shopLink);
  await shot('11-add-web');
  // Put an image on the clipboard, as "press and hold the photo → Copy" does.
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(300, 400);
    const x = c.getContext('2d');
    x.fillStyle = '#eee';
    x.fillRect(0, 0, 300, 400);
    x.fillStyle = '#1f8a8a';
    x.fillRect(60, 60, 180, 280);
    const blob = await c.convertToBlob({ type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  });
  await page.getByRole('button', { name: 'Paste image' }).click();
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  assert.equal(await page.getByLabel('Name').inputValue(), 'Teal linen shirt');
  assert.equal(await page.getByLabel('Product link').inputValue(), shopLink);
  const prompt = claudeCalls.at(-1).body.messages[0].content.find((c) => c.type === 'text').text;
  assert.match(prompt, /product photo from an online shop/);
  assert.ok(prompt.includes(shopLink), 'product link given to Claude as a hint');
  await shot('12-web-review');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('4 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.find((i) => i.name === 'Teal linen shirt').link, shopLink);

  // 10. Image address: blocked everywhere -> guidance; blocked shop -> image proxy; open CDN works.
  await page.goto(BASE + '#/add');
  await page.getByLabel('Or paste the image address').fill('https://dead.shop.example/img/1.jpg');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(/does not let apps download/).waitFor();
  await shot('13-add-web-blocked');
  await page.getByLabel('Or paste the image address').fill('https://locked.shop.example/img/1.jpg');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  assert.ok(proxied.includes('https://locked.shop.example/img/1.jpg'), 'downloaded through the image proxy');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.goto(BASE + '#/add');
  await page.getByLabel('Or paste the image address').fill('https://cdn.shop.example/img/2.jpg');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('heading', { name: 'Scan' }).waitFor();

  // 11. Android share sheet -> Wardrove (service worker share target).
  const swCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await installRoutes(swCtx);
  await swCtx.addInitScript((cfg) => localStorage.setItem('wardrove.config.v1', JSON.stringify(cfg)), {
    owner: 'me',
    repo: 'wardrove-data',
    token: 'github_pat_test',
    branch: '',
    anthropicKey: 'sk-ant-test',
    model: 'claude-opus-5-5',
  });
  const sp = await swCtx.newPage();
  sp.on('pageerror', (e) => errors.push(e.message));
  await sp.goto(BASE);
  await sp.getByText('4 items').waitFor({ timeout: 15000 });
  await sp.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r));
  });
  const shareRes = await sp.evaluate(async (b64) => {
    const fd = new FormData();
    fd.append('title', 'Jeans');
    fd.append('text', 'Look at these https://shop.example/p/teal-jeans-42');
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    fd.append('image', new File([bytes], 'shared.jpg', { type: 'image/jpeg' }));
    const r = await fetch('share-target', { method: 'POST', body: fd });
    // The service worker answers with a redirect to the app (served from its precache).
    return { status: r.status, isApp: (await r.text()).includes('<div id="root">') };
  }, images.teal.toString('base64'));
  assert.deepEqual(shareRes, { status: 200, isApp: true });
  await sp.goto(BASE + '#/add/shared');
  await sp.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  assert.equal(await sp.getByLabel('Product link').inputValue(), 'https://shop.example/p/teal-jeans-42');
  await swCtx.close();

  // Dark mode screenshot of the grid.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(BASE);
  await page.getByText('4 items').waitFor();
  await page.waitForTimeout(500);
  await shot('09-grid-dark');

  // 13. Item photos: make the label photo the main one, then remove the old main.
  await page.goto(BASE);
  await page.getByText('Navy crew-neck t-shirt').click();
  await page.getByRole('button', { name: 'Photo 2' }).click();
  await page.getByRole('button', { name: 'Make main' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  let navy = w.items.find((i) => i.name === 'Navy crew-neck t-shirt');
  const [oldMain, oldExtra] = [`photos/${navy.id}.jpg`, navy.photo];
  assert.notEqual(navy.photo, oldMain, 'main photo swapped');
  assert.equal(navy.extraPhotos[0].photo, oldMain);
  await page.getByText('Navy crew-neck t-shirt').click();
  await page.getByRole('button', { name: 'Photo 2' }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Remove this photo' }).click();
  await page.getByRole('button', { name: 'Photo 2' }).waitFor({ state: 'detached' });
  // Add one back in the editor (uploaded on save).
  await page.getByRole('button', { name: 'Add photo' }).click();
  await page.getByTestId('add-photo-library').setInputFiles({ name: 'back.jpg', mimeType: 'image/jpeg', buffer: images.green });
  await page.getByRole('button', { name: 'Photo 2' }).waitFor();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  navy = w.items.find((i) => i.name === 'Navy crew-neck t-shirt');
  assert.equal(navy.photo, oldExtra);
  assert.equal(gh.readFile(oldMain), undefined, 'removed photo deleted from the repo');
  assert.equal(navy.extraPhotos.length, 1);
  assert.ok(gh.readFile(navy.extraPhotos[0].photo), 'photo added in the editor committed');

  // 14. Filter by tag.
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'gift', exact: true }).click();
  await page.getByRole('button', { name: /^All/ }).waitFor();
  assert.equal(await page.locator('.tile').count(), 1);
  await shot('15-tag-filter');
  await page.getByRole('button', { name: 'gift', exact: true }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();

  // 15. Outfits: build one from the wardrobe.
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Outfits' }).click();
  await page.getByRole('heading', { name: 'Save your first outfit' }).waitFor();
  await page.getByRole('button', { name: 'New outfit' }).first().click();
  await page.getByRole('button', { name: 'Choose pieces' }).click();
  await page.getByRole('dialog', { name: 'Choose pieces' }).waitFor();
  await page.getByRole('button', { name: 'Navy crew-neck t-shirt' }).click();
  await page.getByRole('button', { name: 'Olive chinos' }).click();
  await shot('16-picker');
  await page.getByRole('button', { name: 'Done (2)' }).click();
  // Seasons/occasions are pre-filled from what the pieces have in common.
  assert.equal(await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'Spring' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('group', { name: 'Seasons' }).getByRole('button', { name: 'Winter' }).getAttribute('aria-pressed'), 'false');
  assert.equal(await page.getByRole('group', { name: 'Occasions' }).getByRole('button', { name: 'Casual' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('Name').getAttribute('placeholder'), 'Navy crew-neck t-shirt + Olive chinos');
  await page.getByLabel('Name').fill('Weekend basics');
  await page.getByLabel('New tag').fill('weekend');
  await page.getByLabel('New tag').press('Enter');
  await shot('17-outfit-editor');
  await page.getByRole('button', { name: 'Save outfit' }).click();
  await page.getByText('Weekend basics').waitFor();
  await synced();
  await shot('18-outfits');
  let book = JSON.parse(gh.readFile('outfits.json').toString());
  assert.equal(book.outfits.length, 1);
  const weekend = book.outfits[0];
  assert.equal(weekend.name, 'Weekend basics');
  assert.equal(weekend.itemIds.length, 2);
  assert.deepEqual(weekend.seasons, ['spring', 'summer']);
  assert.deepEqual(weekend.tags, ['weekend']);
  assert.match(gh.log()[0], /^Add outfit "Weekend basics"/);

  // 16. From an item: see its outfits, start a new outfit with it, add a photo.
  await page.getByRole('button', { name: 'Clothes' }).click();
  await page.getByText('Olive chinos').click();
  await page.getByRole('heading', { name: /Outfits/ }).waitFor();
  await page.getByText('Weekend basics').waitFor();
  await page.getByRole('button', { name: 'Create outfit with this' }).click();
  await page.getByRole('button', { name: 'Remove Olive chinos' }).waitFor();
  await page.getByRole('button', { name: 'Add pieces' }).click();
  await page.getByRole('button', { name: 'Teal linen shirt' }).click();
  await page.getByRole('button', { name: 'Done (2)' }).click();
  await page.getByTestId('add-photo-library').setInputFiles({ name: 'mirror.jpg', mimeType: 'image/jpeg', buffer: images.navy });
  await page.getByRole('button', { name: 'Photo 1' }).waitFor();
  await page.getByRole('button', { name: 'Save outfit' }).click();
  await page.getByRole('button', { name: 'Outfits' }).waitFor();
  await synced();
  book = JSON.parse(gh.readFile('outfits.json').toString());
  assert.equal(book.outfits.length, 2);
  const second = book.outfits.find((o) => o.id !== weekend.id);
  assert.equal(second.name, 'Teal linen shirt + Olive chinos');
  assert.equal(second.photos.length, 1);
  assert.ok(gh.readFile(second.photos[0].photo), 'outfit photo committed');

  // 17. Edit an outfit (remove a piece), then delete the other one.
  await page.goto(BASE + '#/outfits');
  await page.getByText('Weekend basics').click();
  await page.getByRole('button', { name: 'Remove Olive chinos' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  book = JSON.parse(gh.readFile('outfits.json').toString());
  assert.equal(book.outfits.find((o) => o.id === weekend.id).itemIds.length, 1);
  await page.goto(BASE + '#/outfit/' + second.id);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete outfit' }).click();
  await page.getByText('1 outfit').waitFor();
  await synced();
  book = JSON.parse(gh.readFile('outfits.json').toString());
  assert.deepEqual(book.outfits.map((o) => o.name), ['Weekend basics']);
  assert.equal(gh.readFile(second.photos[0].photo), undefined, 'outfit photo deleted');
  await page.goto(BASE);

  // 18. "Paste from Claude": details written by Claude in the chat app, no API call.
  await page.getByRole('button', { name: 'More ways to add' }).click();
  await page.getByRole('menuitem', { name: /Paste from Claude/ }).click();
  await page.getByRole('heading', { name: 'Paste from Claude' }).waitFor();
  await page.getByRole('button', { name: 'Copy instructions for Claude' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  const prompt2 = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(prompt2, /"wardrove": 1/);
  await shot('19-import');
  const answer = `Sure! Here are both:\n\n\`\`\`json\n${JSON.stringify({
    wardrove: 1,
    items: [
      {
        name: 'Black chelsea boots', category: 'shoes', subcategory: 'chelsea boots', colors: ['black'],
        pattern: 'solid', material: 'leather', brand: 'Bootmaker', fit: '', seasons: ['autumn', 'winter', 'spring'],
        occasions: ['casual', 'smart'], formality: 3, warmth: 3, tags: ['classic'], notes: '',
        link: 'https://shop.example/p/chelsea', images: ['https://cdn.shop.example/chelsea.jpg'],
      },
      {
        name: 'Grey wool coat', category: 'outerwear', subcategory: 'overcoat', colors: ['gray'],
        pattern: 'solid', material: 'wool', brand: 'Coatco', seasons: ['fall', 'winter'], occasions: ['work'],
        formality: 4, warmth: 5, tags: [], link: 'https://dead.shop.example/p/coat',
        images: ['https://dead.shop.example/coat.jpg'],
      },
    ],
  }, null, 2)}\n\`\`\`\nAnything else?`;
  await page.evaluate((t) => navigator.clipboard.writeText(t), answer);
  const callsBefore = claudeCalls.length;
  await page.getByRole('button', { name: 'Paste answer' }).click();
  await page.getByRole('heading', { name: /To review \(2\)/ }).waitFor();
  await page.getByText('Needs a photo').waitFor({ timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll('.draft-row img').length === 1);
  await shot('20-imported');
  assert.equal(claudeCalls.length, callsBefore, 'imported drafts are not sent to the Claude API');
  await page.getByRole('button', { name: /Save all( ready)? \(1\)/ }).click();
  await page.getByRole('heading', { name: /To review \(1\)/ }).waitFor();
  // The coat's photo could not be downloaded: add it by hand.
  await page.getByText('Grey wool coat').click();
  await page.getByText(/Couldn.t download the product photo/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Save', exact: true }).isDisabled(), true);
  await page.getByTestId('add-photo-library').setInputFiles({ name: 'coat.jpg', mimeType: 'image/jpeg', buffer: images.red });
  await page.getByRole('button', { name: 'Save', exact: true }).waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('.actions .btn:not(.primary)')?.hasAttribute('disabled'));
  await shot('21-import-review');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('6 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const boots = w.items.find((i) => i.name === 'Black chelsea boots');
  const coat = w.items.find((i) => i.name === 'Grey wool coat');
  assert.ok(boots && coat, 'both imported items saved');
  assert.deepEqual(
    { cat: boots.category, brand: boots.brand, review: boots.needsReview, link: boots.link },
    { cat: 'shoes', brand: 'Bootmaker', review: false, link: 'https://shop.example/p/chelsea' },
  );
  assert.deepEqual(coat.colors, ['grey']);
  assert.deepEqual(coat.seasons, ['autumn', 'winter']);
  assert.ok(gh.readFile(boots.photo) && gh.readFile(coat.photo), 'photos committed');
  await page.goto(BASE);

  // 12. iPhone-style photo: pixels stored landscape + EXIF "rotate 90°" must be saved upright.
  await page.emulateMedia({ colorScheme: 'light' });
  const sideways = await (async () => {
    const p = await ctx.newPage();
    await p.setViewportSize({ width: 800, height: 600 });
    await p.setContent('<body style="margin:0;background:#1f8a8a"></body>');
    const jpg = await p.screenshot({ type: 'jpeg' });
    await p.close();
    return withExifOrientation(jpg, 6);
  })();
  await page.getByTestId('camera-input').setInputFiles({ name: 'IMG_9999.jpg', mimeType: 'image/jpeg', buffer: sideways });
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  await page.getByLabel('Name').fill('Rotated test');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('7 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const rotated = w.items.find((i) => i.name === 'Rotated test');
  assert.deepEqual(jpegSize(gh.readFile(rotated.photo)), { width: 600, height: 800 }, 'photo saved upright');
  assert.deepEqual(jpegSize(gh.readFile(rotated.thumb)), { width: 360, height: 480 }, 'thumb saved upright');

  const relevantErrors = errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource/.test(e));
  assert.deepEqual(relevantErrors, [], 'no page errors');
  console.log('E2E OK. Commits:\n  ' + gh.log().join('\n  '));
  await browser.close();
  server.kill();
}

let server;
main().catch((e) => {
  console.error(e);
  server?.kill();
  process.exit(1);
});
