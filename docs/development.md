# Development

Wardrove is a static web app (React 19 + TypeScript + Vite, installable as a PWA) with no server
of its own. It talks directly from the phone to GitHub (storage) and, with the user's own keys, to
Anthropic (tagging), fal.ai and Google Gemini (try-on). The garment cut-out runs on the phone.

## Commands

```bash
npm install
npm run dev        # http://localhost:5173/wardrove/
npm test           # unit tests (vitest)
npm run lint       # oxlint
npm run build      # type-check + production build into dist/
npm run e2e        # full phone-sized browser test of the built app (needs Playwright + Chromium)
node test/e2e.cjs /tmp/shots   # same, saving a screenshot of every step
```

`npm run dev` and `npm run build` first copy MediaPipe's WebAssembly runtime into
`public/segment/` (`scripts/copy-segmenter.mjs`; the copies are git-ignored).

To try the app on a real phone during development, run `npm run dev -- --host` and open the
network URL. The camera needs HTTPS or localhost, so the deployed Pages URL is often easier.

## Deploy

- `.github/workflows/ci.yml`: lint, unit tests and build on every branch push and pull request.
- `.github/workflows/deploy.yml`: the same, then deploys to GitHub Pages on every push to `master`.

Pages serves the app at `https://<user>.github.io/wardrove/`. The service worker precaches the
app shell, so the installed app opens offline and updates itself on the next launch after a deploy.

## How it works

- **Storage** (`src/lib/github.ts`): the data repo is read with one tree request; every save is
  one commit made with the Git Data API (blobs → tree → commit → move the branch). If someone else
  committed in between (another phone, a laptop), it rebuilds on top of the new commit and retries.
- **Offline first** (`src/state/app.ts`, `src/lib/local.ts`, `src/lib/ops.ts`): every change is an
  operation in an outbox in IndexedDB, applied to the screen immediately. A background loop
  commits the outbox in batches; repeated changes to the same bag are merged. Photos are cached in
  IndexedDB too.
- **Tagging** (`src/lib/tagger.ts`): Claude vision with a JSON-schema structured output, low effort,
  server-side fallback. Several new photos are tagged one after another in the background.
- **Cut-out** (`src/lib/segment.ts`, `src/lib/mask.ts`): MediaPipe's interactive segmenter
  ("magic touch", Apache 2.0) in WebAssembly on the CPU, fed a 1024 px copy of the photo. From its
  confidence map: keep the blob under the point, fill small specks, soft edge (`blobAt`). The first
  guess tries a few points when the aimed one scores badly (`blobScore`: blobs that run off the
  frame or are tiny/huge are floor or sofa), then drops pieces whose colour is typical of the
  background (`dropBackgroundColours`, colour histograms inside vs outside). When saving, the edge
  is snapped to the photo (`refineEdges`: local garment vs background colour in a band around the
  edge), scaled up to the full photo, composited on white and cropped to 3:4. The live camera runs
  the same model on 320 px frames at up to 5 per second and follows the blob's centre
  (`centroid`). Model and runtime (`public/segment/`) are cached by the service worker on first
  use, with the package version in the URL.
- **Photo editor** (`src/lib/photoEdit.ts`): the preview is CSS (transforms and filters); saving
  draws the same transform on a canvas and applies the same colour maths as the CSS filters, so
  the result matches the preview.

## Source map

| File | Role |
| --- | --- |
| **State and storage** | |
| `src/state/app.ts` | App state store, sync loop, outbox, tagging queue, scan drafts |
| `src/lib/github.ts` | Git Data API storage: load, atomic commits, retry on conflicts |
| `src/lib/ops.ts` | Pure helpers: apply outbox operations to the data, list files to write, commit messages |
| `src/lib/local.ts` | IndexedDB: image cache, outbox, drafts, try-on poses |
| `src/lib/config.ts` | Settings and keys (this browser's localStorage only) |
| `src/lib/types.ts` | Data model and vocabularies (schema of the JSON files), normalisation, photo helpers |
| **Adding clothes** | |
| `src/lib/images.ts` | Resize/compress photos (photo, thumbnail, AI copy), EXIF rotation |
| `src/lib/tagger.ts` | Claude tagging (also re-classifying, with the owner's details as a hint) |
| `src/lib/reclassify.ts`, `src/state/reclassify.ts` | Re-classify: field-by-field diff, apply, cost estimate; background queue (3 at a time) |
| `src/lib/shouldBuy.ts` | Wishlist verdict: duplicates, goes-with count, new outfits, gaps filled, cost per wear |
| `src/lib/stylist.ts` | Ask Claude: wardrobe as text, JSON-schema answer, ids checked against the wardrobe |
| `src/lib/webimage.ts`, `public/share-target.js` | Photos from shops: clipboard, image address, Android share target |
| `src/lib/importText.ts` | "Paste from Claude": instructions for Claude and the answer parser |
| `src/lib/similar.ts` | Duplicate warning / "Similar in your wardrobe" |
| `src/lib/segment.ts`, `src/lib/mask.ts` | On-device garment cut-out |
| `src/lib/native.ts` | iPhone app bridge (Capacitor): Apple's subject lift via the `SubjectLift` plugin of jacagi/wardrove-app |
| `src/lib/photoEdit.ts` | Photo editor maths |
| **Organising** | |
| `src/lib/goesWith.ts` | "Goes with" styling rules |
| `src/lib/requirements.ts` | Bag requirements ("5 × T-shirts"): presets, matching, slots |
| `src/lib/laundry.ts` | Laundry status changes, "All clean", the basket |
| `src/lib/stats.ts`, `src/lib/money.ts` | Stats (periods, most/never worn, cost per wear, categories, colours, gaps); currency and price parsing |
| `src/lib/dressMe.ts` | Outfit suggestions: weather → warmth and layers, occasion, Goes with pair scores, rotation by wear log, shuffle, keep, swap |
| `src/lib/weather.ts` | Open-Meteo forecast and city search, location, one-hour cache |
| `src/lib/wears.ts` | Wear log: local dates, per-garment and per-outfit stats, month calendar |
| `src/lib/tripPlan.ts` | Day-by-day trip plans: days from dates, looks, plan vs bag checks, adding planned clothes to the bag |
| `src/lib/vocab.ts`, `src/lib/tags.ts` | Tag groups and garment types: synonyms, spelling, tidy-up rules, rename/merge, guidance text for Claude |
| `src/lib/tryon/` | Virtual try-on: engines (fal.ai Bria/FASHN, Gemini), dressing order |
| `src/lib/appearance.ts` | Theme, accent colour, grid size |
| `src/lib/platform.ts`, `src/lib/bytes.ts` | iOS / standalone detection, base64 helpers |
| **Screens** (`src/ui/`) | |
| `Home.tsx`, `TopBar.tsx`, `SyncPill.tsx`, `ItemThumb.tsx` | Wardrobe grid, search, filters, tabs, sync status |
| `ScanPages.tsx`, `Capture.tsx` | Scan / review screens, photo inputs |
| `CameraPage.tsx`, `Cutout.tsx` | Smart camera and cut-out editor |
| `PhotoEditor.tsx`, `Photos.tsx` | Photo editor, photo gallery strip (add, main, edit, cut out, remove) |
| `ItemPage.tsx`, `ItemForm.tsx`, `TagInput.tsx`, `TypeInput.tsx` | Garment page and its form, tag and type pickers |
| `StatsPage.tsx` | Stats page |
| `Wishlist.tsx` | Wishlist page and the Should I buy it? panel |
| `AskClaude.tsx`, `Retag.tsx`, `ReclassifyPage.tsx` | Ask Claude card; re-classify review and page |
| `Laundry.tsx` | Laundry switch on a garment, basket card on Today |
| `Today.tsx`, `Worn.tsx` | Today tab: outfit suggestion and weather; wear diary (calendar) and the Worn today button |
| `TagsPage.tsx` | Tags and types: tidy-up, rename, merge, remove |
| `Similar.tsx`, `GoesWith.tsx` | Duplicate warning, similar and goes-with sections |
| `Outfits.tsx`, `ItemPicker.tsx` | Outfits list and editor, clothes picker |
| `Luggage.tsx`, `Requirements.tsx`, `TripPlan.tsx`, `useUndo.tsx` | Bags, requirements, day-by-day plan, undo snackbar |
| `TryOn.tsx` | Try-on panel |
| `AddFromWeb.tsx`, `ImportPage.tsx`, `importNav.ts`, `usePaste.ts` | Shop websites, Paste from Claude, clipboard |
| `SettingsPage.tsx` | Setup and settings |
| `hooks.ts`, `Icon.tsx` | Routing (`#/…`), store hooks, scroll lock, icons |
| **Other** | |
| `vite.config.ts` | Build, PWA manifest, service worker caching |
| `scripts/remove-backgrounds.py` | Bulk background cleaning for the data repo (below) |
| `scripts/copy-segmenter.mjs`, `scripts/make-icons.cjs` | Build helpers |
| `test/e2e.cjs`, `test/fake-github.cjs` | End-to-end test with fake GitHub, Anthropic, Gemini and shops |

## iPhone app

[jacagi/wardrove-app](https://github.com/jacagi/wardrove-app) wraps this web app with Capacitor.
Its GitHub workflow checks out this repo (the branch with the same name, else `master`), builds it
with `BASE_PATH=/`, syncs it into the Xcode project and builds an unsigned `.ipa` for AltStore.
Native features are Capacitor plugins in that repo; the web side reaches them through
`src/lib/native.ts`, which reports "not available" in the browser so the web versions are used.

## Tests

- **Unit tests** (`src/lib/*.test.ts`) cover the storage engine against an in-memory fake GitHub,
  the outbox maths, importing, matching rules, mask clean-up and the photo-editor maths.
- **End-to-end** (`test/e2e.cjs`) runs the built app in a phone-sized Chromium with GitHub, Anthropic,
  Gemini and a shop faked, and a fake webcam (a generated video of a T-shirt) for the smart camera.
  It walks through every feature (numbered steps) and checks the commits and files in the fake repo.
  On failure it saves `FAILED.png` next to the screenshots.

## Cleaning photo backgrounds in bulk

[`scripts/remove-backgrounds.py`](../scripts/remove-backgrounds.py) cuts each garment's main photo
out onto a white background using open-source models that run on your computer (rembg: ISNet +
BiRefNet-lite combined), with no API costs. It's a bit more precise than the phone's smart camera.
The clean photo becomes the main one and the original stays as the second photo. Photos that
already have a plain background are skipped.

```bash
pip install "rembg[cpu]" pillow scipy
python scripts/remove-backgrounds.py ../wardrove-data --sheet /tmp/before-after.jpg
```

Check the before/after sheet, then commit and push the data repo. Options: `--only ID`,
`--skip ID`, `--force` (also photos with a plain background), `--prefer ID=MODEL`,
`--single-colour ID[=TOL]` for one-colour garments, `--models`. Or ask Claude Code to "clean the
new photos".

## Conventions

- Keep the JSON schema backwards compatible: add fields with defaults in `normalize*`
  (`src/lib/types.ts`), never rename.
- Every feature gets a section in the [user guide](user-guide.md), an entry in the
  [changelog](../CHANGELOG.md), and an e2e step.
