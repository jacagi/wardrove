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

/**
 * A one-frame Y4M video of a navy T-shirt on a light, slightly noisy floor:
 * Chromium's fake webcam plays it in a loop.
 */
function fakeCameraVideo(file) {
  const W = 600;
  const H = 800;
  const shirt = [[0.25, 0.2], [0.75, 0.2], [0.95, 0.32], [0.84, 0.42], [0.8, 0.82], [0.2, 0.82], [0.16, 0.42], [0.05, 0.32]];
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = shirt.length - 1; i < shirt.length; j = i++) {
      const [xi, yi] = shirt[i];
      const [xj, yj] = shirt[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 9) - 4;
  const rgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [r, g, b] = inside(x / W, y / H) ? [31, 42, 77] : [228 + noise(), 224 + noise(), 216 + noise()];
      rgb.set([r, g, b], (y * W + x) * 3);
    }
  const Y = Buffer.alloc(W * H);
  const U = Buffer.alloc((W / 2) * (H / 2));
  const V = Buffer.alloc((W / 2) * (H / 2));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      Y[y * W + x] = Math.round(0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2]);
      if (x % 2 === 0 && y % 2 === 0) {
        const k = (y / 2) * (W / 2) + x / 2;
        U[k] = Math.round(128 - 0.1687 * rgb[i] - 0.3313 * rgb[i + 1] + 0.5 * rgb[i + 2]);
        V[k] = Math.round(128 + 0.5 * rgb[i] - 0.4187 * rgb[i + 1] - 0.0813 * rgb[i + 2]);
      }
    }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\nFRAME\n`), Y, U, V]));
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
  const video = path.join(require('node:os').tmpdir(), 'wardrove-fake-camera.y4m');
  fakeCameraVideo(video);
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
  });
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

    // Open-Meteo: a city search and a mild, rainy day.
    await c.route('https://geocoding-api.open-meteo.com/**', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify({ results: [{ name: 'Lisbon', latitude: 38.7167, longitude: -9.1333, admin1: 'Lisbon', country: 'Portugal' }] }),
      }),
    );
    await c.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify({
          daily: { temperature_2m_max: [16.4], temperature_2m_min: [9.1], precipitation_probability_max: [60], weather_code: [61] },
          current: { temperature_2m: 12.3 },
        }),
      }),
    );
    await c.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(req) });
      const body = JSON.parse(req.postData());
      claudeCalls.push({ headers: await req.allHeaders(), body });
      const reply = (answer) =>
        route.fulfill({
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
            usage: { input_tokens: 3000, output_tokens: 300 },
          }),
        });
      // "Should I buy it?": an honest skip, with one outfit around the wish.
      if (typeof body.system === 'string' && body.system.includes('decide whether to buy')) {
        const text = body.messages[0].content;
        const wishId = text.split('<wishlist_item>\n')[1].split(' | ')[0];
        const bottom = text.split('\n').find((l) => l.includes(' | bottom/'))?.split(' | ')[0];
        return reply({
          verdict: 'skip',
          summary: 'You already own almost the same shirt.',
          reasons: ['Same colour and cut as your teal linen shirt', 'Goes with your chinos'],
          outfits: [{ title: 'Summer linen', item_ids: [wishId, bottom, 'ghost'], why: 'Breezy.' }],
          instead: 'A light rain jacket would add more to your wardrobe.',
        });
      }
      // "Ask Claude": pick a top, bottoms and shoes that aren't away, plus one made-up id.
      if (typeof body.system === 'string' && body.system.includes('personal stylist')) {
        const lines = body.messages[0].content.split('\n').filter((l) => l.includes(' | ') && !l.includes('AWAY') && !l.includes('NEEDS REPAIR'));
        const pick = (cat) => lines.find((l) => l.split(' | ')[2].startsWith(cat + '/'))?.split(' | ')[0];
        const ids = [pick('top'), pick('bottom'), pick('shoes'), 'made-up-id'].filter(Boolean);
        return reply({
          outfits: [{ title: 'Smart dinner', item_ids: ids, why: 'Clean lines for a nice dinner; the boots keep it relaxed.' }],
          note: 'A blazer would make this dressier.',
        });
      }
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
  currentPage = page;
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
  // The in-app camera opens for the next item; close it.
  await page.getByRole('button', { name: /Save & scan next/ }).click();
  await page.getByRole('button', { name: 'Close camera' }).click();
  await page.getByRole('heading', { name: 'Scan' }).waitFor();
  await page.goto(BASE);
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

  // 10. Image address: a shop that blocks downloads gets guidance; an open CDN works.
  await page.goto(BASE + '#/add');
  await page.getByLabel('Or paste the image address').fill('https://locked.shop.example/img/1.jpg');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText(/does not let apps download/).waitFor();
  await shot('13-add-web-blocked');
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
        link: 'https://shop.example/p/chelsea',
      },
      {
        name: 'Grey wool coat', category: 'outerwear', subcategory: 'overcoat', colors: ['gray'],
        pattern: 'solid', material: 'wool', brand: 'Coatco', seasons: ['fall', 'winter'], occasions: ['work'],
        formality: 4, warmth: 5, tags: [], link: 'https://shop.example/p/coat',
      },
    ],
  }, null, 2)}\n\`\`\`\nAnything else?`;
  await page.evaluate((t) => navigator.clipboard.writeText(t), answer);
  const callsBefore = claudeCalls.length;
  await page.getByRole('button', { name: 'Paste answer' }).click();
  await page.getByRole('heading', { name: /To review \(2\)/ }).waitFor();
  assert.equal(await page.getByText('Needs a photo').count(), 2);
  assert.equal(await page.getByRole('button', { name: /Save all/ }).isDisabled(), true, 'nothing to save without photos');
  await shot('20-imported');
  // You add the photos yourself on the review screen.
  await page.getByText('Black chelsea boots').click();
  assert.equal(await page.locator('.photo-hint').getByRole('link', { name: 'Open product page' }).getAttribute('href'), 'https://shop.example/p/chelsea');
  assert.equal(await page.getByRole('button', { name: /Save & next/ }).isDisabled(), true);
  await shot('21-import-review');
  await page.getByTestId('add-photo-library').setInputFiles({ name: 'boots.jpg', mimeType: 'image/jpeg', buffer: images.navy });
  await page.getByRole('button', { name: 'Photo 1' }).waitFor();
  await page.getByRole('button', { name: /Save & next/ }).click();
  await page.getByLabel('Name').and(page.locator('[value="Grey wool coat"]')).waitFor();
  await page.getByTestId('add-photo-library').setInputFiles({ name: 'coat.jpg', mimeType: 'image/jpeg', buffer: images.red });
  await page.getByRole('button', { name: 'Photo 1' }).waitFor();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  assert.equal(claudeCalls.length, callsBefore, 'imported drafts are not sent to the Claude API');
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

  // 19. Luggage: a bag with clothes, an outfit, quantities and a packing checklist.
  await page.getByRole('button', { name: 'Luggage' }).click();
  await page.getByRole('heading', { name: 'Pack your first bag' }).waitFor();
  await page.getByRole('button', { name: 'New bag' }).first().click();
  await page.getByLabel('Name').fill('Lisbon weekend');
  await page.getByLabel('From').fill('2026-12-20');
  await page.getByLabel('To').fill('2026-12-23');
  await page.getByRole('button', { name: 'Create bag' }).click();
  await page.getByRole('button', { name: 'Add clothes' }).click();
  await page.getByRole('dialog', { name: 'Add clothes' }).waitFor();
  await page.getByRole('button', { name: 'Black chelsea boots' }).click();
  await page.getByRole('button', { name: 'Grey wool coat' }).click();
  await page.getByRole('button', { name: 'Done (2)' }).click();
  await page.getByRole('button', { name: 'Add an outfit' }).click();
  await page.getByRole('button', { name: /Weekend basics/ }).click();
  await page.getByRole('button', { name: 'More Navy crew-neck t-shirt' }).click();
  await page.getByRole('button', { name: 'More Navy crew-neck t-shirt' }).click();
  await page.getByRole('button', { name: 'Packed: Black chelsea boots' }).click();
  await page.getByLabel('Add something else').fill('Charger');
  await page.getByLabel('Add something else').press('Enter');
  await page.getByRole('button', { name: 'Packed: Charger' }).click();
  await page.getByText('2 of 4 packed').waitFor();
  await shot('22-bag');
  await synced();
  let luggage = JSON.parse(gh.readFile('luggage.json').toString());
  assert.equal(luggage.bags.length, 1);
  let lisbon = luggage.bags[0];
  assert.deepEqual([lisbon.name, lisbon.startDate, lisbon.endDate], ['Lisbon weekend', '2026-12-20', '2026-12-23']);
  const entryOf = (bag, name) => bag.entries.find((e) => w.items.find((i) => i.id === e.itemId)?.name === name);
  assert.deepEqual(entryOf(lisbon, 'Black chelsea boots'), { itemId: boots.id, qty: 1, packed: true });
  assert.equal(entryOf(lisbon, 'Navy crew-neck t-shirt').qty, 3);
  assert.deepEqual(lisbon.extras.map((x) => [x.text, x.packed]), [['Charger', true]]);

  // Hide packed, unpack all, remove a piece.
  await page.getByRole('button', { name: 'Hide packed' }).click();
  assert.equal(await page.getByRole('button', { name: 'Packed: Black chelsea boots' }).count(), 0);
  await page.getByRole('button', { name: 'Hide packed' }).click();
  await page.getByRole('button', { name: 'Unpack all' }).click(); // no confirm dialog any more
  await page.getByText('0 of 4 packed').waitFor();
  await page.getByText('Everything marked as not packed').waitFor();
  await page.getByRole('button', { name: 'Remove Grey wool coat' }).click();
  await page.getByText('0 of 3 packed').waitFor();
  // Pack all, then undo it.
  await page.getByRole('button', { name: 'Pack all' }).click();
  await page.getByText('All 3 packed').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('34-bag-head');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('0 of 3 packed').waitFor();

  // A second bag copied from the first, then deleted.
  await page.goto(BASE + '#/luggage');
  await page.getByText('Lisbon weekend').waitFor();
  await shot('23-luggage');
  await page.getByRole('button', { name: 'New bag' }).click();
  await page.getByLabel('Name').fill('Porto');
  await page.getByLabel('Start from').selectOption({ label: 'A copy of “Lisbon weekend”' });
  await page.getByRole('button', { name: 'Create bag' }).click();
  await page.getByText('0 of 3 packed').waitFor();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete bag' }).click();
  await page.getByText('1 bag', { exact: true }).waitFor();
  await synced();
  luggage = JSON.parse(gh.readFile('luggage.json').toString());
  assert.deepEqual(luggage.bags.map((b) => b.name), ['Lisbon weekend']);
  lisbon = luggage.bags[0];
  assert.equal(lisbon.entries.length, 2);
  assert.ok(lisbon.entries.every((e) => !e.packed) && lisbon.extras.every((x) => !x.packed));
  await page.goto(BASE);

  // 20. Condition: mark something broken, find it, send it to the tailor, mark it fixed.
  await page.getByText('Olive chinos').click();
  await page.getByRole('group', { name: 'Condition' }).getByRole('button', { name: 'Needs repair' }).click();
  await page.getByLabel('What needs fixing').fill('Missing button');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('1 item to fix or at the tailor').waitFor();
  assert.equal(await page.locator('.tile-badge.repair').count(), 1);
  await shot('24-to-fix');
  await page.getByText('1 item to fix or at the tailor').click();
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 1);
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  let chinos = w.items.find((i) => i.name === 'Olive chinos');
  assert.deepEqual([chinos.condition, chinos.damage], ['needs-repair', 'Missing button']);
  await page.getByText('Olive chinos').click();
  await page.getByText('Needs repair').first().waitFor();
  await shot('25-repair-banner');
  await page.getByRole('button', { name: 'At the tailor' }).first().click();
  await page.locator('.repair-banner').getByText('At the tailor').waitFor();
  await page.getByRole('button', { name: 'Fixed' }).click();
  await page.locator('.repair-banner').waitFor({ state: 'detached' });
  // Navigate in the app: a reload straight after the tap could cut off the save to IndexedDB.
  await page.getByRole('button', { name: 'Back' }).click();
  await synced();
  // "Synced" can show a moment before the last change is queued: wait for the data itself.
  const chinosNow = () =>
    JSON.parse(gh.readFile('wardrobe.json').toString()).items.find((i) => i.name === 'Olive chinos');
  await waitFor(() => chinosNow().condition === 'good', 'chinos marked fixed');
  chinos = chinosNow();
  assert.deepEqual([chinos.condition, chinos.damage], ['good', '']);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();

  // 21. Let go: mark a garment to sell, find it, then archive it once it's gone.
  await page.getByText('Red merino jumper').click();
  await page.getByRole('group', { name: 'Keep or let go?' }).getByRole('button', { name: 'To sell' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('1 item to sell, donate or throw away').waitFor();
  assert.equal(await page.locator('.tile-letgo').count(), 1);
  await shot('26-let-go');
  await page.getByText('1 item to sell, donate or throw away').click();
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 1);
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.find((i) => i.name === 'Red merino jumper').letGo, 'sell');
  await page.getByText('Red merino jumper').click();
  await page.locator('.letgo-banner').getByText('To sell').waitFor();
  await page.getByRole('button', { name: 'Gone' }).click();
  await page.getByText('5 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const jumper2 = w.items.find((i) => i.name === 'Red merino jumper');
  assert.deepEqual([jumper2.status, jumper2.letGo], ['archived', 'sell']);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();

  // 22. Quantity: several identical units of one garment.
  await page.getByText('Teal linen shirt').click();
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('5 items · 7 pieces').waitFor();
  await page.locator('.tile-qty', { hasText: '×3' }).waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.find((i) => i.name === 'Teal linen shirt').quantity, 3);
  // The Lisbon bag asks for 3 of the navy t-shirt, but there is only 1.
  await page.goto(BASE + '#/luggage');
  await page.getByText('Lisbon weekend').click();
  await page.getByText('You have 1').waitFor();
  await shot('27-bag-qty');
  await page.goto(BASE);

  // 23. Duplicate warning: scanning something you already own offers to count one more.
  await page.getByTestId('camera-input').setInputFiles({ name: 'again.jpg', mimeType: 'image/jpeg', buffer: images.navy });
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  await page.getByText('Looks like you already have this').waitFor();
  await shot('28-duplicate');
  await page.getByRole('button', { name: /Same item: count one more \(Navy crew-neck t-shirt ×2\)/ }).click();
  await page.getByText('5 items · 8 pieces').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  assert.equal(w.items.filter((i) => i.name === 'Navy crew-neck t-shirt').length, 1, 'no duplicate created');
  assert.equal(w.items.find((i) => i.name === 'Navy crew-neck t-shirt').quantity, 2);
  assert.equal(await page.getByRole('heading', { name: /To review/ }).count(), 0);

  // 24. Goes with: suggestions on an item page and stars in the outfit picker.
  await page.getByText('Teal linen shirt').click();
  const goes = page.getByRole('region', { name: 'Goes with' });
  await goes.waitFor();
  await goes.getByText('Olive chinos').waitFor();
  assert.equal(await goes.getByText('Teal linen shirt').count(), 0);
  await goes.scrollIntoViewIfNeeded();
  await shot('29-goes-with');
  await page.goto(BASE + '#/outfit/new');
  await page.getByRole('button', { name: 'Choose pieces' }).click();
  await page.getByRole('button', { name: 'Teal linen shirt' }).click();
  await page.getByRole('button', { name: 'Olive chinos' }).locator('.match-star').waitFor();
  await shot('30-picker-stars');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.goto(BASE);

  // 25. Start a new item from the clipboard: a photo, a Claude answer, a product link, nothing.
  const copyImage = () =>
    page.evaluate(async () => {
      const c = new OffscreenCanvas(300, 400);
      const x = c.getContext('2d');
      x.fillStyle = '#eee';
      x.fillRect(0, 0, 300, 400);
      x.fillStyle = '#c8312f';
      x.fillRect(60, 60, 180, 280);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await c.convertToBlob({ type: 'image/png' }) })]);
    });
  const pasteFromMenu = async () => {
    await page.getByRole('button', { name: 'More ways to add' }).click();
    await page.getByRole('menuitem', { name: 'Paste from clipboard' }).click();
  };
  const discardDraft = async (what) => {
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Discard' }).click();
    // Navigate inside the app like a person would (page.goto(BASE) would reload
    // the page, racing the draft's removal from local storage).
    await page.evaluate(() => {
      location.hash = '#/';
    });
    await page.getByRole('button', { name: 'More ways to add' }).waitFor();
    assert.equal(await page.getByText(/waiting\s+for review/).count(), 0, `a draft was left behind after: ${what}`);
  };
  await copyImage();
  await pasteFromMenu();
  await page.getByRole('heading', { name: 'Review' }).waitFor();
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  await shot('31-paste-photo');
  await discardDraft('paste photo');

  await page.evaluate((t) => navigator.clipboard.writeText(t), '```json\n{"wardrove":1,"items":[{"name":"Grey scarf","category":"accessory","colors":["grey"]}]}\n```');
  await pasteFromMenu();
  await page.getByText('Details from Claude chat').waitFor();
  assert.equal(await page.getByLabel('Name').inputValue(), 'Grey scarf');
  await discardDraft('paste Claude answer');

  await page.evaluate((t) => navigator.clipboard.writeText(t), 'Look: https://shop.example/p/scarf-123');
  await pasteFromMenu();
  await page.getByRole('heading', { name: 'Add from the web' }).waitFor();
  assert.equal(await page.getByLabel('Product link').inputValue(), 'https://shop.example/p/scarf-123');
  await page.getByText(/clipboard had a product link/).waitFor();
  await page.goto(BASE);

  await page.evaluate(() => navigator.clipboard.writeText('hello'));
  const nothing = new Promise((resolve) =>
    page.once('dialog', (d) => {
      resolve(d.message());
      void d.accept();
    }),
  );
  await pasteFromMenu();
  assert.match(String(await nothing), /Nothing to paste/);

  // Cmd/Ctrl+V of an image on the main screen.
  await page.evaluate(async () => {
    const c = new OffscreenCanvas(200, 260);
    c.getContext('2d').fillRect(0, 0, 200, 260);
    const file = new File([await c.convertToBlob({ type: 'image/png' })], 'pasted.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
  });
  await page.getByRole('heading', { name: 'Review' }).waitFor();
  await discardDraft('keyboard paste');

  // 26. Bag requirements: "5 × T-shirts" with one slot per t-shirt.
  await page.goto(BASE + '#/luggage');
  await page.getByText('Lisbon weekend').click();
  await page.getByRole('button', { name: 'Add a requirement' }).click();
  await page.getByRole('button', { name: 'T-shirts', exact: true }).click();
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'Add 5 t-shirts' }).click();
  await page.getByText('0/5 chosen').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Choose T-shirts \d$/ }).count(), 5);
  // One slot: only t-shirts are offered at first.
  await page.getByRole('button', { name: 'Choose T-shirts 1' }).click();
  const tPicker = page.getByRole('dialog', { name: 'T-shirts' });
  await tPicker.waitFor();
  assert.equal(await tPicker.getByRole('button', { name: 'Teal linen shirt' }).count(), 0, 'a shirt is not a t-shirt');
  await tPicker.getByRole('button', { name: 'Navy crew-neck t-shirt' }).click();
  await page.getByText('1/5 chosen').waitFor();
  // Several at once, from all clothes.
  await page.getByRole('button', { name: 'Choose 4 at once' }).click();
  await tPicker.getByRole('button', { name: 'Show all clothes' }).click();
  await tPicker.getByRole('button', { name: 'Teal linen shirt' }).click();
  await tPicker.getByRole('button', { name: 'Done (1/4)' }).click();
  await page.getByText('2/5 chosen').waitFor();
  await page.getByText('3 still to choose').waitFor();
  // One tap on the slot's circle ticks it off; tap again to untick.
  await page.getByRole('button', { name: 'Packed: Teal linen shirt' }).click();
  await page.getByRole('button', { name: 'Packed: Teal linen shirt', pressed: true }).waitFor();
  await page.getByRole('button', { name: 'Packed: Teal linen shirt' }).click();
  await page.getByRole('button', { name: 'Packed: Teal linen shirt', pressed: false }).waitFor();
  // Mark the first one packed from its slot.
  await page.getByRole('button', { name: 'T-shirts 1: Navy crew-neck t-shirt' }).click();
  await page.getByRole('dialog', { name: 'Navy crew-neck t-shirt' }).getByRole('button', { name: 'Packed' }).click();
  await page.getByRole('button', { name: 'T-shirts 1: Navy crew-neck t-shirt (packed)' }).waitFor();
  await page.getByRole('button', { name: 'Fewer T-shirts' }).click();
  await page.getByText('2/4 chosen').waitFor();
  // Removing a requirement happens straight away, with Undo instead of a confirm dialog.
  await page.getByRole('button', { name: 'Add a requirement' }).click();
  await page.getByRole('button', { name: 'Socks', exact: true }).click();
  await page.getByRole('button', { name: 'One fewer' }).click();
  await page.getByRole('button', { name: 'One fewer' }).click();
  await page.getByRole('button', { name: 'Add 1 socks' }).click();
  let dialogShown = false;
  const onDialog = (d) => {
    dialogShown = true;
    void d.dismiss();
  };
  page.on('dialog', onDialog);
  await page.getByRole('button', { name: 'Remove Socks' }).click();
  await page.getByText('Socks removed').waitFor();
  await shot('33-undo');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Remove Socks' }).waitFor();
  await page.getByRole('button', { name: 'Remove Socks' }).click();
  await page.getByText('Socks removed').waitFor();
  page.off('dialog', onDialog);
  assert.equal(dialogShown, false, 'no confirm dialog');
  assert.equal(await page.getByRole('button', { name: 'Remove Socks' }).count(), 0);
  // A reminder: "7 × Socks", one tick, no specific socks.
  await page.getByRole('button', { name: 'Add a requirement' }).click();
  await page.getByRole('button', { name: 'Socks', exact: true }).click();
  await page.getByRole('button', { name: 'Just a reminder' }).click();
  for (let k = 0; k < 4; k++) await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'Add 7 socks' }).click();
  await page.getByText('7 × Socks').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Choose Socks/ }).count(), 0, 'no slots for a reminder');
  await page.getByRole('button', { name: 'Pick each one instead' }).click();
  await page.getByRole('button', { name: 'Choose Socks 7' }).waitFor();
  await page.getByRole('button', { name: 'Just a reminder' }).click();
  await page.getByRole('button', { name: 'Packed: 7 Socks' }).click();
  await page.getByRole('button', { name: 'Packed: 7 Socks', pressed: true }).waitFor();
  await page.getByRole('region', { name: 'What to pack' }).scrollIntoViewIfNeeded();
  await shot('32-requirements');
  await synced();
  luggage = JSON.parse(gh.readFile('luggage.json').toString());
  const lisbonReqs = luggage.bags.find((b) => b.name === 'Lisbon weekend').requirements;
  assert.deepEqual(lisbonReqs.map((r) => r.label), ['T-shirts', 'Socks']);
  assert.deepEqual([lisbonReqs[1].soft, lisbonReqs[1].packed, lisbonReqs[1].slots.length], [true, true, 7]);
  const req = luggage.bags.find((b) => b.name === 'Lisbon weekend').requirements[0];
  assert.equal(req.label, 'T-shirts');
  const navyId = w.items.find((i) => i.name === 'Navy crew-neck t-shirt').id;
  const tealId = w.items.find((i) => i.name === 'Teal linen shirt').id;
  assert.deepEqual(req.slots, [
    { itemId: navyId, packed: true },
    { itemId: tealId, packed: false },
    { itemId: null, packed: false },
    { itemId: null, packed: false },
  ]);
  await page.goto(BASE);

  // 27. Virtual try-on (Gemini, faked): your photo + key in Settings, try on an outfit, save the result.
  const geminiCalls = [];
  await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(req) });
    geminiCalls.push({ url: req.url(), body: JSON.parse(req.postData()) });
    await route.fulfill({
      status: 200,
      headers: { ...cors(req), 'content-type': 'application/json' },
      body: JSON.stringify({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: images.teal.toString('base64') } }] } }],
      }),
    });
  });
  await page.goto(BASE + '#/settings');
  // Two poses at once; the first is the default.
  await page.getByTestId('my-photo-input').setInputFiles([
    { name: 'me-front.jpg', mimeType: 'image/jpeg', buffer: images.green },
    { name: 'me-side.jpg', mimeType: 'image/jpeg', buffer: images.red },
  ]);
  await page.getByRole('img', { name: 'Your try-on photo 2' }).waitFor();
  await page.getByRole('button', { name: 'Pose 1 (default)' }).waitFor();
  await page.getByRole('region', { name: 'Your try-on photos' }).scrollIntoViewIfNeeded();
  await shot('37-poses');
  await page.getByLabel('Gemini API key').fill('AIza-test');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.getByText(/Connected to/).waitFor();
  await page.goto(BASE + '#/outfits');
  await page.getByText('Weekend basics').click();
  await page.getByRole('button', { name: 'Try on this outfit' }).click();
  const tryon = page.getByRole('dialog', { name: 'Try on' });
  await tryon.getByRole('radio', { name: /Whole outfit/ }).waitFor();
  assert.equal(await tryon.getByRole('radio', { name: /Whole outfit/ }).getAttribute('aria-checked'), 'true');
  assert.match(await tryon.getByRole('radio', { name: /Quick/ }).innerText(), /Needs your fal\.ai key/);
  await tryon.getByRole('button', { name: 'Pose 2' }).click();
  await shot('35-tryon');
  await tryon.getByRole('button', { name: 'Try it on' }).click();
  await tryon.getByRole('img', { name: 'You wearing it' }).waitFor({ timeout: 15000 });
  assert.equal(geminiCalls.length, 1);
  assert.match(geminiCalls[0].url, /models\/gemini-3\.1-flash-image:generateContent\?key=AIza-test$/);
  assert.equal(geminiCalls[0].body.contents[0].parts.filter((p) => p.inline_data).length, 2, 'your photo + 1 piece');
  assert.equal(await guessColor(geminiCalls[0].body.contents[0].parts[1].inline_data.data), 'red', 'the chosen pose is sent');
  await shot('36-tryon-result');
  await tryon.getByRole('button', { name: 'Save to the outfit' }).click();
  await tryon.getByRole('button', { name: 'Saved' }).waitFor();
  await tryon.getByRole('button', { name: 'Close' }).click();
  await page.goto(BASE + '#/outfits');
  await synced();
  book = JSON.parse(gh.readFile('outfits.json').toString());
  const tried = book.outfits.find((o) => o.name === 'Weekend basics');
  assert.equal(tried.photos.length, 1);
  assert.ok(gh.readFile(tried.photos[0].photo), 'try-on photo committed');
  assert.ok(!gh.readFile('wardrobe.json').toString().includes('me.jpg'), 'your own photo is not uploaded');
  await page.goto(BASE);

  // 28. Appearance: theme, accent colour and grid size.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(BASE + '#/settings');
  const look = page.getByRole('region', { name: 'Appearance' });
  await look.getByRole('button', { name: 'Dark' }).click();
  const rootStyle = () =>
    page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      bg: getComputedStyle(document.body).backgroundColor,
      accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      meta: document.querySelector('meta[name="theme-color"]').content,
    }));
  let st = await rootStyle();
  assert.deepEqual([st.theme, st.bg, st.meta], ['dark', 'rgb(21, 20, 18)', '#151412']);
  await look.getByRole('radio', { name: 'Navy' }).click();
  st = await rootStyle();
  assert.equal(st.accent, '#93b3e8', 'dark shade of navy');
  await look.getByRole('button', { name: 'Compact' }).click();
  await look.scrollIntoViewIfNeeded();
  await shot('38-appearance');
  await look.getByRole('button', { name: 'Light' }).click();
  st = await rootStyle();
  assert.deepEqual([st.theme, st.accent], ['light', '#2a4675']);
  await page.goto(BASE);
  await page.getByText('Teal linen shirt').waitFor();
  const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length);
  assert.equal(cols, 3, 'compact grid has 3 columns on a phone');
  await shot('39-compact-navy');
  // Survives a reload, then back to the defaults.
  await page.reload();
  await page.getByText('Teal linen shirt').waitFor();
  st = await rootStyle();
  assert.deepEqual([st.theme, st.accent], ['light', '#2a4675']);
  await page.goto(BASE + '#/settings');
  await look.getByRole('button', { name: 'Automatic' }).click();
  await look.getByRole('radio', { name: 'Forest' }).click();
  await look.getByRole('button', { name: 'Comfortable' }).click();
  st = await rootStyle();
  assert.equal(st.theme, undefined);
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
  await page.getByText('6 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const rotated = w.items.find((i) => i.name === 'Rotated test');
  assert.deepEqual(jpegSize(gh.readFile(rotated.photo)), { width: 600, height: 800 }, 'photo saved upright');
  assert.deepEqual(jpegSize(gh.readFile(rotated.thumb)), { width: 360, height: 480 }, 'thumb saved upright');

  // 29. Smart camera: live outline of the garment, cut-out on capture, original kept as a second photo.
  await page.goto(BASE + '#/scan');
  await page.getByRole('button', { name: 'Take photo' }).click();
  await page.waitForURL(/#\/camera/);
  await page.getByText('Outlined.', { exact: false }).waitFor({ timeout: 60000 });
  await shot('29a-camera');
  // The overlay really was drawn: the T-shirt's centre is clear, the floor is washed out.
  const ov = await page.locator('.camera-frame canvas').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const at = (x, y) => d[(Math.round(y * (c.height - 1)) * c.width + Math.round(x * (c.width - 1))) * 4 + 3];
    return { centre: at(0.5, 0.55), floor: at(0.5, 0.95) };
  });
  assert.ok(ov.centre < 20 && ov.floor > 60, `live overlay ${JSON.stringify(ov)}`);
  await page.getByRole('button', { name: 'Take photo' }).click();
  const useCut = page.getByRole('button', { name: 'Use cut-out' });
  await page.getByText('Tap the piece of clothing').waitFor({ timeout: 30000 });
  await page.locator('.cutout-busy').waitFor({ state: 'detached', timeout: 30000 });
  await shot('29b-cutout');
  // Tapping the floor in "Remove" mode finds nothing to remove; undo is not offered.
  await page.getByRole('radio', { name: /Remove/ }).click();
  await page.getByTestId('cutout-frame').click({ position: { x: 5, y: 5 } });
  await page.locator('.cutout-busy').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByTestId('cutout-preview').waitFor();
  await shot('29c-preview');
  await useCut.click();
  await page.getByText('to review').waitFor();
  await page.getByRole('button', { name: /to review/ }).click();
  await page.getByText('2 photos').waitFor({ timeout: 15000 });
  await page.locator('.draft-row').filter({ hasText: '2 photos' }).click();
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  await page.getByLabel('Name').fill('Camera tee');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('7 items').waitFor();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const cam = w.items.find((i) => i.name === 'Camera tee');
  assert.equal(cam.extraPhotos.length, 1, 'original kept as a second photo');
  const cutSize = jpegSize(gh.readFile(cam.photo));
  assert.ok(cutSize.width !== 600 && Math.abs(cutSize.width / cutSize.height - 0.75) < 0.02, `cut-out cropped to 3:4: ${JSON.stringify(cutSize)}`);
  assert.deepEqual(jpegSize(gh.readFile(cam.extraPhotos[0].photo)), { width: 600, height: 800 }, 'original unchanged');

  // Cut out an existing photo from the item page: it becomes the main photo.
  await page.getByText('Rotated test').click();
  await page.getByRole('button', { name: 'Cut out' }).click();
  await page.locator('.cutout-busy').waitFor({ state: 'detached', timeout: 30000 });
  await useCut.click();
  await page.locator('.cutout').waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Photo 2' }).waitFor();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const rot = w.items.find((i) => i.name === 'Rotated test');
  assert.equal(rot.extraPhotos.length, 1);
  assert.equal(rot.extraPhotos[0].photo, rotated.photo, 'the original moved behind the cut-out');

  // 30. Photo editor: square frame, quarter turn, resize, straighten, brighter. The edit replaces the photo.
  const before = rot.photo;
  await page.getByText('Rotated test').click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByTestId('edit-frame').waitFor();
  // The page behind is locked: no scrolling, no scroll bar; everything fits on a small phone.
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflow), 'hidden');
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.scrollY), scrollBefore, 'page behind the editor does not scroll');
  await page.setViewportSize({ width: 375, height: 667 });
  const saveBox = await page.getByRole('button', { name: 'Save photo' }).boundingBox();
  assert.ok(saveBox.y + saveBox.height <= 667, `Save photo visible on a small phone (${saveBox.y})`);
  await shot('30-photo-editor-small');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('radio', { name: 'Square' }).click();
  await page.getByRole('button', { name: 'Rotate right' }).click();
  await page.getByRole('slider', { name: /Size/ }).fill('0.8');
  await page.getByRole('slider', { name: /Straighten/ }).fill('5');
  // Drag the photo a little.
  const fb = await page.getByTestId('edit-frame').boundingBox();
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
  await page.mouse.down();
  await page.mouse.move(fb.x + fb.width / 2 + 30, fb.y + fb.height / 2 + 10, { steps: 4 });
  await page.mouse.up();
  await shot('30a-photo-editor-frame');
  await page.getByRole('tab', { name: 'Light' }).click();
  await page.getByRole('slider', { name: /Brightness/ }).fill('1.2');
  await page.getByRole('button', { name: 'Reset brightness' }).waitFor();
  await shot('30b-photo-editor-light');
  await page.getByRole('button', { name: 'Save photo' }).click();
  await page.locator('.photo-editor').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('scroll-locked')), false);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  const edited = w.items.find((i) => i.name === 'Rotated test');
  assert.notEqual(edited.photo, before, 'edited copy saved as a new file');
  assert.equal(edited.extraPhotos.length, 1, 'still two photos');
  const sq = jpegSize(gh.readFile(edited.photo));
  assert.equal(sq.width, sq.height, `square photo ${JSON.stringify(sq)}`);
  assert.ok(!gh.readFile(before), 'the replaced photo was deleted');

  // 31. Tags and types: Claude gets the vocabulary; the form fixes types and tags; tidy-up and rename everywhere.
  assert.match(claudeCalls[0].body.messages[0].content.find((c) => c.type === 'text').text, /Tags say what the item is LIKE[\s\S]*Formality, 1-5/);
  await page.goto(BASE);
  await page.getByText('Olive chinos').first().click();
  await page.getByRole('textbox', { name: 'Type', exact: true }).fill('Khakis');
  await page.getByRole('button', { name: 'Use “chinos”' }).waitFor();
  await page.getByLabel('New tag').fill('cosy');
  await page.getByLabel('New tag').press('Enter');
  await page.getByText('“cosy” added as “cozy”.').waitFor();
  await page.getByLabel('New tag').fill('winter');
  await page.getByLabel('New tag').press('Enter');
  await page.getByText('“winter” is a season').waitFor();
  await page.getByRole('button', { name: 'Browse all tags' }).click();
  await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'preppy' }).click();
  await shot('31a-tag-picker');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  let chinos2 = w.items.find((i) => i.name === 'Olive chinos');
  assert.equal(chinos2.subcategory, 'Khakis');
  assert.ok(chinos2.tags.includes('cozy') && chinos2.tags.includes('preppy') && !chinos2.tags.includes('winter'), JSON.stringify(chinos2.tags));
  assert.ok(chinos2.seasons.includes('winter'), 'winter moved to seasons');

  await page.goto(BASE + '#/settings');
  await page.getByRole('button', { name: /Manage tags and types · \d+ to tidy/ }).click();
  await page.getByText('Type “Khakis” → “chinos”').waitFor();
  await shot('31b-tidy');
  await page.getByRole('button', { name: /Apply all/ }).click();
  await page.getByText('Everything is consistent.').waitFor();
  await waitFor(() => JSON.parse(gh.readFile('wardrobe.json').toString()).items.every((i) => i.subcategory === i.subcategory.toLowerCase()), 'tidy-up synced');
  w = JSON.parse(gh.readFile('wardrobe.json').toString());
  chinos2 = w.items.find((i) => i.name === 'Olive chinos');
  assert.equal(chinos2.subcategory, 'chinos');
  assert.ok(w.items.every((i) => i.subcategory === i.subcategory.toLowerCase()), 'types tidied');

  // Rename "cozy" to "soft" everywhere, then remove "gift" and undo.
  await page.getByRole('group', { name: 'Feel' }).getByRole('button', { name: /^cozy/ }).click();
  await page.getByLabel('New name for tag cozy').fill('soft');
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('group', { name: 'Feel' }).getByRole('button', { name: /^soft/ }).waitFor();
  await page.getByRole('group', { name: 'Your own tags' }).getByRole('button', { name: /^gift/ }).click();
  await page.getByRole('button', { name: /Remove from all/ }).click();
  await page.getByText('Removed “gift”').waitFor();
  await shot('31c-tags');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('group', { name: 'Your own tags' }).getByRole('button', { name: /^gift/ }).waitFor();
  await waitFor(() => {
    const items = JSON.parse(gh.readFile('wardrobe.json').toString()).items;
    return items.some((i) => i.tags.includes('gift')) && !items.some((i) => i.tags.includes('cozy'));
  }, 'tag renamed, removal undone');

  // 32. Trip plan by day: plan looks per day, see what's missing, add the rest to the bag.
  await page.goto(BASE + '#/luggage');
  await page.getByText('Lisbon weekend').click();
  await page.getByRole('tab', { name: /Days/ }).click();
  await page.getByRole('button', { name: 'Plan 4 days' }).click();
  const day1 = page.getByRole('region', { name: /^Day 1/ });
  await day1.getByRole('button', { name: 'Choose clothes' }).click();
  const pickDialog = page.getByRole('dialog');
  await pickDialog.getByRole('button', { name: /^Navy crew-neck t-shirt/ }).click();
  await pickDialog.getByRole('button', { name: /^Olive chinos/ }).click();
  await pickDialog.getByRole('button', { name: /^Done/ }).click();
  await page.getByText('Day 1: no shoes').waitFor();
  const day2 = page.getByRole('region', { name: /^Day 2/ });
  await day2.getByRole('button', { name: 'Same as day 1' }).click();
  await day2.getByRole('button', { name: /Add a look/ }).click();
  await day2.getByRole('group', { name: 'Evening' }).getByRole('button', { name: 'Choose clothes' }).click();
  await pickDialog.getByRole('button', { name: /^Camera tee/ }).click();
  await pickDialog.getByRole('button', { name: /^Olive chinos/ }).click();
  await pickDialog.getByRole('button', { name: /^Black chelsea boots/ }).click();
  await pickDialog.getByRole('button', { name: /^Done/ }).click();
  await page.getByText(/2 garments you.ll wear aren.t in the bag/).waitFor();
  await page.getByText('Nothing planned yet for day 3, 4.').waitFor();
  await shot('32b-trip-plan-day');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('tab', { name: /Days/ }).scrollIntoViewIfNeeded();
  await shot('32a-trip-plan-check');
  await page.getByRole('button', { name: 'Add them to the bag' }).click();
  await page.getByText(/garments? you.ll wear/).waitFor({ state: 'detached' });
  await waitFor(() => {
    const bag = JSON.parse(gh.readFile('luggage.json').toString()).bags.find((b) => b.name === 'Lisbon weekend');
    const items = JSON.parse(gh.readFile('wardrobe.json').toString()).items;
    const inBagOf = (name) => {
      const id = items.find((i) => i.name === name).id;
      return bag.entries.some((e) => e.itemId === id) || bag.requirements.some((q) => q.slots.some((s) => s.itemId === id));
    };
    const inBag = inBagOf('Camera tee') && inBagOf('Olive chinos');
    return bag.days.length === 4 && bag.days[1].looks.length === 2 && bag.days[1].looks[0].itemIds.length === 2 && inBag;
  }, 'trip plan synced with the planned tee in the bag');
  // The packing list is still one tap away.
  await page.getByRole('tab', { name: 'Packing list' }).click();
  await page.getByRole('button', { name: 'Add clothes' }).waitFor();

  // 33. Wear log: worn today (with Undo), another day, an outfit, the diary, filters and sorting.
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayYmd = ymd(new Date());
  const yesterdayYmd = ymd(new Date(Date.now() - 86400000));
  await page.goto(BASE);
  await page.getByText('Olive chinos').first().click();
  await page.getByText('Not worn yet').waitFor();
  await page.getByRole('button', { name: 'Wear today' }).click();
  await page.getByText('Logged as worn today').waitFor();
  await page.getByText('Worn once · last today').waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('Not worn yet').waitFor();
  await page.getByRole('button', { name: 'Wear today' }).click();
  await page.getByRole('button', { name: 'Another day…' }).click();
  await page.getByLabel('Day worn').fill(yesterdayYmd);
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  await page.getByText('Worn 2 times · last today').waitFor();
  await shot('33a-worn-item');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Outfits' }).click();
  await page.getByText('Weekend basics').first().click();
  await page.getByRole('button', { name: 'Wearing it today' }).click();
  await page.getByText('Worn once · last today').waitFor();
  // Tapping again un-marks it; Undo brings it back.
  await page.getByRole('button', { name: 'Worn today' }).click();
  await page.getByText('No longer marked as worn today').waitFor();
  await page.getByText('Not worn yet').waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('Worn once · last today').waitFor();
  await page.goto(BASE + '#/worn');
  await page.getByRole('region', { name: 'Today' }).or(page.locator('.worn-day')).first().waitFor();
  assert.equal(await page.locator('.worn-day .wear-row').count(), 2, 'two looks today');
  await page.locator('.worn-day').getByText('Weekend basics').waitFor();
  await shot('33b-worn-diary');
  await page.getByRole('button', { name: /never worn →/ }).click();
  await page.getByText('Never worn').first().waitFor();
  const neverNames = await page.locator('.tile-name').allTextContents();
  assert.ok(!neverNames.some((n) => n.startsWith('Olive chinos')), 'worn chinos not in "never worn"');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Never worn', exact: true }).click();
  await page.getByRole('radio', { name: 'Most worn' }).click();
  assert.match(await page.locator('.tile-name').first().textContent(), /^Olive chinos/);
  await page.locator('.tile-worn').first().getByText('Worn 2× · today').waitFor();
  await shot('33c-most-worn');
  await page.getByRole('radio', { name: 'Newest' }).click();
  await synced();
  await waitFor(() => {
    const log = JSON.parse(gh.readFile('wears.json')?.toString() ?? '{"wears":[]}').wears;
    return log.length === 3 && log.filter((x) => x.date === todayYmd).length === 2 && log.some((x) => x.date === yesterdayYmd) && log.some((x) => x.outfitId);
  }, 'wear log committed');

  // 34. Today / Dress me: weather for a city, suggestion, keep a piece, shuffle, swap, wear it, save it.
  await page.goto(BASE + '#/today');
  await page.getByRole('button', { name: /Today/ }).first().waitFor();
  await page.getByLabel('City').fill('Lisbon');
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('button', { name: 'Lisbon, Portugal' }).click();
  await page.getByText('16° / 9°').waitFor();
  await page.getByText(/60% rain · Lisbon/).waitFor();
  const suggested = page.getByRole('list', { name: 'Suggested outfit' });
  await suggested.waitFor();
  const firstNames = await suggested.locator('.dress-name').allTextContents();
  assert.ok(firstNames.length >= 3, `an outfit with at least 3 pieces: ${firstNames.join(' + ')}`);
  await shot('34a-dress-me');
  // Keep the first piece, shuffle: it stays.
  await suggested.getByRole('button', { name: `Keep ${firstNames[0]}` }).click();
  await page.getByRole('button', { name: 'Shuffle' }).click();
  await suggested.getByRole('button', { name: `Unlock ${firstNames[0]}` }).waitFor();
  const afterShuffle = await suggested.locator('.dress-name').allTextContents();
  assert.ok(afterShuffle.includes(firstNames[0]), 'kept piece survives the shuffle');
  await page.getByRole('button', { name: 'Wear this' }).click();
  await page.getByText('Logged as worn today').waitFor();
  await page.getByRole('button', { name: 'Logged' }).waitFor();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Saved to your outfits').waitFor();
  await shot('34b-dress-me-kept');
  await synced();
  await waitFor(() => {
    const log = JSON.parse(gh.readFile('wears.json').toString()).wears;
    const fits = JSON.parse(gh.readFile('outfits.json').toString()).outfits;
    const ids = (names) => {
      const items = JSON.parse(gh.readFile('wardrobe.json').toString()).items;
      return names.map((n) => items.find((i) => i.name === n)?.id).sort().join();
    };
    const want = ids(afterShuffle);
    return log.some((w) => [...w.itemIds].sort().join() === want) && fits.some((f) => [...f.itemIds].sort().join() === want);
  }, 'suggested outfit logged and saved');

  // 35. Price, cost per wear and stats.
  await page.goto(BASE);
  await page.getByText('Olive chinos').first().click();
  await page.getByLabel(/^Price/).fill('79,95');
  await page.getByLabel('Bought').fill('2026-10');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  await page.getByText('Olive chinos').first().click();
  await page.getByText(/per wear/).waitFor();
  await shot('35a-cost-per-wear');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Stats' }).click();
  await page.getByRole('heading', { name: 'Stats' }).waitFor();
  await page.getByRole('radio', { name: 'All time' }).click();
  await page.locator('.kpi').filter({ hasText: 'Wardrobe value' }).getByText(/79[.,]95/).waitFor();
  await page.getByRole('region', { name: 'Most worn' }).getByText('Olive chinos').waitFor();
  await page.getByRole('region', { name: 'Cost per wear' }).getByText('Olive chinos').first().waitFor();
  await page.getByRole('region', { name: 'Gaps' }).getByText('No rain jacket.').waitFor();
  await shot('35b-stats');
  await page.getByRole('region', { name: 'By category' }).scrollIntoViewIfNeeded();
  await shot('35c-stats-categories');
  await waitFor(() => {
    const c = JSON.parse(gh.readFile('wardrobe.json').toString()).items.find((i) => i.name === 'Olive chinos');
    return c.price === 79.95 && c.bought === '2026-10';
  }, 'price saved');

  // 36. Laundry: in the wash from the garment page, the basket on Today, "All clean", lent to someone.
  await page.goto(BASE);
  await page.getByText('Black chelsea boots').first().click();
  await page.getByRole('radio', { name: 'Wash' }).click();
  await page.getByText('In the wash since today').waitFor();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.locator('.tile').filter({ hasText: 'Black chelsea boots' }).getByText('In the wash').waitFor();
  await page.getByText('Grey wool coat').first().click();
  await page.getByRole('radio', { name: 'Lent' }).click();
  await page.getByLabel('Lent to').fill('Ana');
  await page.getByLabel('Lent to').blur();
  await page.getByText('Lent since today').waitFor();
  await page.goto(BASE + '#/today');
  const laundry = page.getByRole('region', { name: 'Laundry' });
  await laundry.getByText('In the wash', { exact: true }).waitFor();
  await laundry.getByText('Lent to Ana').waitFor();
  await page.getByText(/2 pieces in the wash, at the cleaner.s or lent are/).waitFor();
  const suggestedNow = await page.getByRole('list', { name: 'Suggested outfit' }).locator('.dress-name').allTextContents();
  assert.ok(!suggestedNow.some((n) => /Black chelsea boots|Grey wool coat/.test(n)), `away clothes not suggested: ${suggestedNow}`);
  await laundry.getByRole('button', { name: /Put today.s clothes in the wash/ }).click();
  await laundry.getByText(/put in the wash/).waitFor();
  await laundry.scrollIntoViewIfNeeded();
  await shot('36-laundry');
  await laundry.getByRole('button', { name: 'All clean' }).click();
  await laundry.getByText(/back in the wardrobe/).waitFor();
  await waitFor(() => {
    const items = JSON.parse(gh.readFile('wardrobe.json').toString()).items;
    const by = (n) => items.find((i) => i.name === n);
    return by('Black chelsea boots').laundry === '' && by('Grey wool coat').laundry === 'lent' && by('Grey wool coat').laundryNote === 'Ana' && !items.some((i) => i.laundry === 'wash');
  }, 'laundry saved');

  // 37. Re-classify with Claude: one garment into the form (review, untick, save), then the whole wardrobe.
  await page.goto(BASE);
  await page.getByText('Olive chinos').first().click();
  const retagCallsBefore = claudeCalls.length;
  await page.getByRole('button', { name: 'Re-classify' }).click();
  const review = page.getByRole('group', { name: 'Claude’s suggestion' }).or(page.getByRole('group', { name: "Claude's suggestion" }));
  await review.first().waitFor({ timeout: 20000 });
  assert.match(claudeCalls[retagCallsBefore].body.messages[0].content.find((c) => c.type === 'text').text, /The owner already described this garment[\s\S]*name: Olive chinos/);
  const tagsBox = review.first().locator('label').filter({ hasText: 'Tags' }).locator('input');
  const hadTags = await tagsBox.count();
  if (hadTags) await tagsBox.uncheck();
  await shot('37a-reclassify-one');
  await review.first().getByRole('button', { name: /^Use \d+ change/ }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await synced();
  let chinos3 = JSON.parse(gh.readFile('wardrobe.json').toString()).items.find((i) => i.name === 'Olive chinos');
  assert.equal(chinos3.material, 'cotton', 'Claude’s material applied');
  if (hadTags) assert.ok(chinos3.tags.includes('preppy'), 'unticked tags kept');
  assert.equal(chinos3.price, 79.95, 'price untouched');

  await page.goto(BASE + '#/settings');
  await page.getByRole('button', { name: 'Re-classify with Claude' }).click();
  await page.getByText(/about \$\d/).waitFor();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByText(/(\d+) of \1 done/).waitFor({ timeout: 60000 });
  await shot('37b-reclassify-all');
  const commitsBefore = gh.log().length;
  const applyAll = page.getByRole('button', { name: /Apply all ticked changes/ });
  if (await applyAll.count()) await applyAll.click();
  else for (const b of await page.getByRole('button', { name: /^Apply \d+ change/ }).all()) await b.click();
  await page.getByText(/7 of 7 done · \d+ updated/).waitFor();
  await waitFor(() => gh.log().length > commitsBefore, 'bulk re-classify committed');
  assert.match(gh.log()[0], /^Update .*\+\d+$|^Update .*, .*/, `one commit for several garments: ${gh.log()[0]}`);

  // 38. Ask Claude for an outfit in your own words; only real, available garments come back.
  await page.goto(BASE + '#/today');
  const ask = page.getByRole('region', { name: 'Ask Claude' });
  await ask.getByLabel("What's the plan?").fill('Dinner somewhere nice tonight');
  await ask.getByRole('button', { name: 'Ask' }).click();
  await ask.getByText('Smart dinner').waitFor({ timeout: 20000 });
  await ask.getByText('A blazer would make this dressier.').waitFor();
  const askCall = claudeCalls[claudeCalls.length - 1].body;
  assert.match(askCall.messages[0].content, /<wardrobe>[\s\S]*Weather in Lisbon today: 9–16°C, 60% chance of rain[\s\S]*The plan: Dinner somewhere nice tonight/);
  assert.equal(askCall.output_config.format.type, 'json_schema');
  await ask.locator('.ask-outfit').first().scrollIntoViewIfNeeded();
  await shot('38-ask-claude');
  await ask.getByRole('button', { name: 'Save' }).first().click();
  await waitFor(() => JSON.parse(gh.readFile('outfits.json').toString()).outfits.some((o) => o.name === 'Smart dinner' && !o.itemIds.includes('made-up-id')), 'Claude outfit saved without made-up ids');

  // 39. Wishlist: add a wish from a photo, the quick check, ask Claude, then "I bought it".
  await page.goto(BASE);
  const gridBefore = await page.locator('.tile').count();
  await page.getByRole('button', { name: 'Wishlist' }).click();
  await page.getByText('Nothing on your wishlist').waitFor();
  await page.getByTestId('wish-photo-input').setInputFiles({ name: 'wish.jpg', mimeType: 'image/jpeg', buffer: images.teal });
  await page.getByRole('heading', { name: 'Wishlist item' }).waitFor();
  await page.getByText('Tagged by Claude').waitFor({ timeout: 15000 });
  await page.getByLabel('Name').fill('Teal linen shirt (shop)');
  await page.getByLabel(/^Price/).fill('49,90');
  await page.getByRole('button', { name: 'Save to wishlist' }).click();
  await page.getByRole('heading', { name: 'Wishlist' }).waitFor();
  const wishTile = page.locator('.tile').filter({ hasText: 'Teal linen shirt (shop)' });
  await wishTile.locator('.verdict-badge').waitFor();
  await shot('39a-wishlist');
  await wishTile.click();
  const panel = page.getByRole('region', { name: 'Should I buy it?' });
  await panel.getByText(/Looks like something you already own: Teal linen shirt|similar piece/).waitFor();
  await panel.getByRole('button', { name: 'Ask Claude' }).click();
  await panel.getByText('You already own almost the same shirt.').waitFor({ timeout: 20000 });
  await panel.getByText('Summer linen').waitFor();
  await panel.getByText('Instead: A light rain jacket would add more to your wardrobe.').waitFor();
  await panel.scrollIntoViewIfNeeded();
  await shot('39b-should-i-buy');
  await page.goto(BASE);
  assert.equal(await page.locator('.tile').count(), gridBefore, 'wishes stay out of the wardrobe grid');
  await synced();
  let wishSaved = JSON.parse(gh.readFile('wardrobe.json').toString()).items.find((i) => i.name === 'Teal linen shirt (shop)');
  assert.deepEqual([wishSaved.status, wishSaved.price], ['wish', 49.9]);
  await page.getByRole('button', { name: 'Wishlist' }).click();
  await page.locator('.tile').filter({ hasText: 'Teal linen shirt (shop)' }).click();
  await page.getByRole('button', { name: 'I bought it' }).click();
  await page.getByText('Not worn yet').waitFor();
  await waitFor(() => {
    const w = JSON.parse(gh.readFile('wardrobe.json').toString()).items.find((i) => i.name === 'Teal linen shirt (shop)');
    return w.status === 'active' && /^\d{4}-\d{2}$/.test(w.bought);
  }, 'bought: moved to the wardrobe');

  const relevantErrors = errors.filter(
    // MediaPipe logs its start-up info on the error console.
    (e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource|^INFO: Created TensorFlow Lite/.test(e),
  );
  assert.deepEqual(relevantErrors, [], 'no page errors');
  console.log('E2E OK. Commits:\n  ' + gh.log().join('\n  '));
  await browser.close();
  server.kill();
}

let server;
let currentPage;
main().catch(async (e) => {
  console.error(e);
  // Leave a screenshot of the failure next to the others.
  if (shots && currentPage) await currentPage.screenshot({ path: path.join(shots, 'FAILED.png') }).catch(() => {});
  server?.kill();
  process.exit(1);
});
