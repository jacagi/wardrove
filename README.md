# Wardrove

Scan your clothes with your phone and keep an organised wardrobe. Each photo gets its details
(category, colours, material, seasons, occasions, formality, warmth…) filled in by Claude, and
everything is stored as plain files in **your own private GitHub repository**.

- **Installable phone app** (PWA). Open it in the phone browser and use *Add to Home Screen*.
- **Scan fast**: tap the camera button, snap, check the suggested details, and use *Save & scan next*.
  You can also pick a batch of photos from the gallery, let Claude tag them all, then use *Save all*.
- **Add things you bought online** without scanning them: copy the product photo on the shop's
  website and paste it into the app, or paste the image address. On Android you can also *Share*
  a photo or page from Chrome straight to Wardrove. The product link is saved with the item.
- **Works offline**: saves are queued on the phone and pushed to GitHub when you're back online.
  Several saves are grouped into one commit.
- **Your data, plain files**: `wardrobe.json` + JPEGs in a private repo, with full git history.
  Ready for the upcoming outfit recommender.

## One-time setup

### 1. Turn on GitHub Pages (hosts the app)

In **this** repo (`wardrove`): *Settings → Pages → Build and deployment → Source: **GitHub Actions***.
Every push to `master` then builds and deploys the app to
`https://<your-user>.github.io/wardrove/` (see `.github/workflows/deploy.yml`).

### 2. Create a token for the data repo

Your clothes live in a separate **private** repo (default name `wardrove-data`; it can be empty,
and the app initialises it on first run).

Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new):

- **Repository access**: *Only select repositories* → `wardrove-data`
- **Permissions → Repository permissions → Contents**: *Read and write*
- Pick an expiration you're comfortable with (you can paste a new token in Settings later).

### 3. (Optional) Anthropic API key for auto-tagging

Create a key at <https://console.anthropic.com/settings/keys>. Without it you can still fill in
details by hand. Tagging uses Claude Opus 5.5 by default at low effort, roughly 1–2 cents per photo;
you can switch to Sonnet or Haiku in Settings to make it cheaper.

### 4. Open the app on your phone

Go to `https://<your-user>.github.io/wardrove/`, enter the owner, the repo and the token (plus the
Anthropic key if you have one), then tap **Connect**. Add it to your home screen so it opens
full-screen like a native app.

**On iPhone, add it to the home screen first, then connect.** In Safari, tap Share →
*Add to Home Screen*, open Wardrove from the new icon, and enter your token there. iOS gives the
home-screen app its own storage, separate from Safari, so a setup done in a Safari tab doesn't
carry over. Installed apps are also exempt from Safari's habit of clearing data from sites you
haven't visited for a while.

> Tokens and keys are stored only in that phone's browser storage. They are never committed and
> are sent only to `api.github.com` and `api.anthropic.com`.

## Luggage

The **Luggage** tab holds your packing lists. Tap **+** to make a bag (name, optional dates, or
start from a copy of an earlier bag). Inside a bag:

- **Add clothes** searches your wardrobe; **Add an outfit** adds an outfit's pieces.
- Clothes are grouped head to toe. Use − / + for quantities (− on 1 removes the piece).
- Tap the box (or the circle on a chosen garment's photo) to mark it packed. The bar shows
  **"2 of 8 packed"**, counting only what is actually going in the bag; empty requirement slots are
  shown separately as **"5 still to choose"**. **Pack all** ticks everything at once, *Unpack all*
  resets the bag for the trip home (both with Undo), and *Hide packed* shows what's left.
- **What to pack**: add requirements like *5 × T-shirts* or *2 × Trousers & jeans* (presets or
  your own label). Each one gets a button per unit: tap an empty one to choose a garment (only
  matching clothes are offered, with *Show all clothes* as a fallback), or *Choose N at once*. Tap a
  filled one to mark it packed, change it or empty it. Empty slots count as not packed yet, and a
  "!" warns when a garment is used more times than you own it.
- **Just a reminder**: when adding a requirement, choose *Just a reminder* for things you don't
  want to pick one by one (e.g. **7 × Socks**). It's a single line to tick when packed. You can
  switch a requirement between *pick each one* and *just a reminder* at any time (a requirement
  becomes a reminder only while nothing is chosen in it yet).
- **Other things** is a free list for the rest (charger, passport, toiletries…).

Changes save as you go, with no Save button. Bags are stored in `luggage.json`. Deleting a garment
also removes it from your bags.

## Paste from Claude (no API key)

Don't want to pay for the API? Let Claude fill in the details in the **Claude app**, which is
included in your plan:

1. In Wardrove: **+ → Paste from Claude chat → Copy instructions for Claude**. Paste them into a
   Claude chat, or better, into a Claude **Project's instructions** once.
2. Send Claude a product link (or several, a screenshot, or a photo of the garment).
3. Copy Claude's answer, go back to Wardrove and tap **Paste answer**.

The items show up on the review screen with everything filled in, marked *Needs a photo*. Add the
photos you want yourself: take one, pick one from your library, or copy one on the shop page (the
review screen has an *Open product page* button) and use *Paste image*. The instructions and the
format are in [`src/lib/importText.ts`](src/lib/importText.ts).

## Several photos per item

On the review screen and on every item, the strip under the photo shows all its photos.
Tap **+ Add** to add more (back, care label, a detail) from the camera, your library, or by
pasting. Tap a thumbnail to view it, **Make main** to use it in the grid, or the bin to remove it.
When you add photos during review, Claude looks at all of them, so a photo of the label can fill
in brand, material and size.

## Editing photos

**Edit** on any photo (item, scan in review or outfit) opens a simple editor:

- **Frame**: rotate left/right, flip, shape (Original, 3:4, Square, 4:3), **Size** (zoom in, or
  below 100% to shrink the photo inside a white border), **Straighten** (±15°, with a grid).
  Drag the photo to move it, pinch to resize; **Centre** puts it back in the middle.
- **Light**: brightness, contrast and colour. Tap a value to reset it.

**Save photo** replaces that photo with the edited copy (press **Save changes** on an item or
outfit to keep it). **Reset** undoes everything in the editor.

## Several of the same

If you own identical units of something (a pack of socks, three plain white t-shirts), keep them as
one item and set **How many?** on its page. The grid shows ×3, and the header counts both items and
pieces. Bags warn when you pack more than you own ("You have 1"). A Claude answer for a "5-pack"
comes in with quantity 5.

## Virtual try-on

See a garment or a whole outfit on you before wearing it. It uses your own keys for two services,
which charge per image (Wardrove itself is free):

| Option | Service | Price (approx.) | Good for |
| --- | --- | --- | --- |
| **Quick** | fal.ai: Bria virtual try-on | $0.04 per image | Up to 3 pieces at once, cheapest |
| **Best quality** | fal.ai: FASHN v1.6 | $0.075 per piece | Tops, bottoms, dresses; keeps logos and prints best |
| **Whole outfit** | Google Gemini (Nano Banana 2 / 2.1) | $0.03–0.07 per image | Everything in one image, shoes and accessories too |

Setup (once), in **Settings**:

1. **Your try-on photos**: full-body photos of you, facing the camera, in fitted clothes. Add up
   to 8 poses and tap one to make it the default. They stay on your phone (they are not saved to
   GitHub). In the try-on screen, pick the pose to use from the strip under the preview.
2. **fal.ai key** from <https://fal.ai/dashboard/keys> (add some credit) and/or **Gemini API key**
   from <https://aistudio.google.com/apikey> (image output is not in the free tier, so billing must
   be enabled).

Then tap **Try it on** on a garment, or **Try on this outfit** on a saved outfit, pick an option,
and wait a few seconds. Save the result to the garment's or outfit's photos, share it, or try again.
Your photo and the garment photos are sent to the service you pick. Photos uploaded to fal.ai are
set to expire after one hour.

## Goes with

Every garment's page has a **Goes with** section: the pieces from other categories (bottoms, shoes,
outerwear, accessories…) that pair well with it, best first. It uses simple styling rules, with no AI
or API:

- formality close enough (sneakers still go with chinos);
- at least one season in common;
- colours: neutrals and denim go with anything, classic pairs score higher (blue + brown,
  green + beige, navy + white…), clashing bright colours are left out;
- at most one busy pattern (stripes don't get paired with checks);
- pieces already combined in one of your outfits rank first (★);
- anything that needs repair, is at the tailor or is marked to let go is skipped.

When building an outfit, the clothes picker shows a ★ on pieces that go with what you've already
picked, lists them first, and dims the ones that clash.

## Duplicate warning

When you add a garment, the review screen compares it with your wardrobe: same category, a similar
type (t-shirt = tee, jumper = sweater, trainers = sneakers…) and the same main colour. If it's
probably the same garment, it says *Looks like you already have this* and offers **Same item:
count one more**, which raises the existing item's *How many?* instead of adding a copy. Similar
pieces are shown too, and every garment's page lists *Similar in your wardrobe*.

## Condition

Every garment has a **condition**: *Good*, *Worn*, *Needs repair* or *At the tailor*, plus a short
note on what's wrong (e.g. "missing button"). Set it on the garment's page under *Condition*.

- Garments that need fixing get a wrench badge, and the wardrobe shows a "N items to fix" shortcut
  (also under *Filters → Condition*).
- The garment's page shows the problem with quick **At the tailor** and **Fixed** buttons.
- Outfits and bags flag pieces that need repair or are at the tailor, so you don't pack them by
  mistake.

## Keep or let go

Mark garments you want to get rid of as **To sell**, **To donate** or **To throw away**
(*Keep or let go?* on the garment's page). They get a red strip in the grid, and the wardrobe
shows a "N items to sell, donate or throw away" shortcut (also *Filters → To let go*). Once it's
gone, tap **Gone** on the garment's page: it's archived, so it disappears from your wardrobe but
stays in the history. **Keep it** clears the plan.

## Outfits

Switch to **Outfits** at the top of the main screen and tap **+**:

1. **Choose pieces** from your wardrobe (search and category tabs), then tap Done. Pieces are
   laid out head to toe.
2. Seasons and occasions are pre-filled from what the pieces have in common; change them if you like.
3. Optionally add a name (one is suggested), photos of you wearing it, tags and notes.

Each garment's page lists the outfits that use it and has **Create outfit with this**. Deleting a
garment removes it from its outfits; archived garments stay in outfits, marked "archived".

Outfits are stored in `outfits.json`, separate from `wardrobe.json`:

```json
{
  "version": 1,
  "outfits": [
    {
      "id": "fit-2026-12-01-5e6f7a8b",
      "name": "Weekend basics",
      "itemIds": ["2026-12-01-1a2b3c4d", "2026-12-01-9c8d7e6f"],
      "seasons": ["spring", "summer"],
      "occasions": ["casual"],
      "tags": ["weekend"],
      "notes": "",
      "favorite": false,
      "photos": [],
      "createdAt": "2026-12-01T10:00:00.000Z",
      "updatedAt": "2026-12-01T10:00:00.000Z"
    }
  ]
}
```

## Tags

Type a tag and press **Add** (or Enter) to turn it into a chip; tap × to remove it. Tags you
already use (and a few common style words) appear as suggestions you can tap. You can filter the
wardrobe by tag under *Filters → Tags*.

## Appearance

**Settings → Appearance** (saved per device, applied instantly):

- **Theme**: Automatic (follows the phone's light/dark setting), Light or Dark.
- **Accent colour**: Forest, Navy, Terracotta, Plum, Rose or Graphite, each with a matching
  shade for dark mode.
- **Wardrobe grid**: Comfortable (2 columns on a phone) or Compact (3 columns).

## Smart camera (cut-out on the phone)

**Take photo** opens Wardrove's own camera. It recognises the piece of clothing in front of it
and outlines it live; tap a different spot if it picks the wrong thing (the sofa instead of the
jumper). After you press the shutter you get the **cut-out editor**:

- **Pick**: tap the garment to select it.
- **Add**: tap a part that is missing (a sleeve, a strap).
- **Remove**: tap something that should not be there (a bit of sofa or floor).
- **Preview** shows exactly what will be saved: the garment on white, framed 3:4.

**Use cut-out** keeps the cut-out as the main photo and the original as the second photo;
**Keep original** skips it. The camera stays open so you can go through a pile of clothes, and
the counter at the bottom left takes you to the ones waiting for review.

Any existing photo can be cut out too: **Cut out** on the photo of an item or of a scan in review.

It runs entirely on the phone (MediaPipe's interactive segmenter, "magic touch", in
WebAssembly): free, private and offline. The recogniser (about 20 MB, less over the network)
downloads the first time and is then cached. Works best with the garment on a background of a
different colour; on a similar one, use **Add**/**Remove** or the Mac/PC script below.
Turn it off in **Settings → Camera → Smart camera** to use the iPhone camera directly (the
**iPhone** button in the camera does that for a single photo too, e.g. to use zoom or flash).

## Scanning tips

- One garment per photo, on a plain background: hanging on a door, or laid flat on a bed or the floor.
- Good, even light gives better colours.
- Claude's suggestions are checked by you when you save one by one. Items saved with *Save all*
  are marked **?** ("needs review") so you can go through them later (*Filters → Needs review*).

## Paste from the clipboard

Copied a photo somewhere (Photos, Safari, Instagram, WhatsApp…)? Tap **+ → Paste from clipboard**
(or **Paste** on the Scan screen) to start a new item from it. On iPhone, also tap the small
"Paste" bubble iOS shows. Several copied photos become several items. The same button also
understands a copied Claude answer (imports it), an image address (downloads it when the site
allows) and a product page link (opens *From a shop website* with the link filled in). With a
keyboard, Cmd/Ctrl+V on the main and Scan screens does the same.

## Adding clothes from a shop website

Tap **+ → From a shop website** (or *From a shop website* on the Scan screen):

1. *(Optional)* paste the **product link**. It's saved with the item, and Claude uses it as a hint
   (shop URLs usually contain the product name and brand).
2. Add the **photo**, in one of these ways:
   - **Paste image**: on the shop page, press and hold the product photo, tap **Copy**, then go back
     to Wardrove and tap *Paste image*. Works on iPhone and Android.
   - **Choose from photos**: a saved image or a screenshot of the product.
   - **Image address**: press and hold the photo, tap *Copy image address*, and paste it. This only
     works when the shop allows other sites to download its images. If it doesn't, the app tells
     you to use Paste image instead.
   - **Android only**: install Wardrove to the home screen, then in Chrome use *Share* on the
     product photo (or the page) and pick **Wardrove**. iOS doesn't let web apps appear in the
     share sheet, so on iPhone use Copy → Paste image. After you tap *Paste image*, iOS shows a
     small "Paste" bubble that you also need to tap.

Product photos often show a model wearing a whole outfit. Claude is told to describe only the
product being sold.

## Data format (`wardrove-data` repo)

```
wardrobe.json        # { "version": 1, "items": [ … ] }
outfits.json         # { "version": 1, "outfits": [ … ] } (see Outfits above)
luggage.json         # { "version": 1, "bags": [ { name, startDate, endDate, requirements: [{ label, category, match, slots: [{ itemId, packed }] }], entries: [{ itemId, qty, packed }], extras, … } ] }
photos/<id>.jpg      # main photo, max 1600 px (extra photos: photos/<id>-<suffix>.jpg)
thumbs/<id>.jpg      # thumbnail, max 480 px
README.md
```

An item looks like:

```json
{
  "id": "2026-12-01-1a2b3c4d",
  "name": "Navy oxford shirt",
  "category": "top",
  "subcategory": "oxford shirt",
  "colors": ["navy", "white"],
  "pattern": "solid",
  "material": "cotton",
  "brand": "",
  "size": "M",
  "fit": "regular",
  "quantity": 1,
  "seasons": ["spring", "autumn"],
  "occasions": ["work", "smart", "casual"],
  "formality": 3,
  "warmth": 2,
  "tags": ["preppy", "classic"],
  "notes": "",
  "link": "https://shop.example/oxford-shirt-navy",
  "favorite": false,
  "status": "active",
  "condition": "good",
  "damage": "",
  "letGo": "",
  "photo": "photos/2026-12-01-1a2b3c4d.jpg",
  "thumb": "thumbs/2026-12-01-1a2b3c4d.jpg",
  "extraPhotos": [
    { "photo": "photos/2026-12-01-1a2b3c4d-9f8e7d.jpg", "thumb": "thumbs/2026-12-01-1a2b3c4d-9f8e7d.jpg" }
  ],
  "needsReview": false,
  "createdAt": "2026-12-01T10:00:00.000Z",
  "updatedAt": "2026-12-01T10:00:00.000Z"
}
```

The vocabularies (categories, colours, patterns, seasons, occasions) are defined in
[`src/lib/types.ts`](src/lib/types.ts). `wardrobe.json` can be edited by hand. The app ignores
unknown values and fills in missing fields.

## Cleaning photo backgrounds in bulk (free)

[`scripts/remove-backgrounds.py`](scripts/remove-backgrounds.py) cuts each garment's main photo
out onto a white background using open-source models that run locally (rembg: ISNet + BiRefNet-lite),
with no API costs. These bigger models are a bit more precise than the phone's
[smart camera](#smart-camera-cut-out-on-the-phone). The clean photo becomes the main one and the original stays as the second photo.
Photos that already have a plain background are skipped. Run it on a clone of the data repo,
check the before/after sheet, then commit:

```bash
pip install "rembg[cpu]" pillow scipy
python scripts/remove-backgrounds.py ../wardrove-data --sheet /tmp/before-after.jpg
```

Or just ask Claude Code to "clean the new photos".

## Development

```bash
npm install
npm run dev        # http://localhost:5173/wardrove/
npm test           # unit tests (GitHub storage engine against an in-memory fake GitHub)
npm run build
npm run e2e        # full phone-sized browser test of the built app (needs Playwright + Chromium)
```

To try the camera flow on a real phone during development, run `npm run dev -- --host` and open
the network URL. Camera capture needs HTTPS or localhost, so the deployed Pages URL is the easiest
place to test.

### Architecture

| File | Role |
| --- | --- |
| `src/lib/github.ts` | Git Data API storage: load the repo tree, one atomic commit per save, retry on top of concurrent commits |
| `src/lib/tagger.ts` | Claude vision call with a JSON-schema structured output for the item fields |
| `src/lib/images.ts` | Resize/compress photos on the phone (photo, thumbnail, AI copy) |
| `src/lib/photoEdit.ts`, `src/ui/PhotoEditor.tsx` | Photo editor: frame, rotate, straighten, flip, size, light (CSS preview, same maths on canvas when saving) |
| `src/lib/segment.ts`, `src/lib/mask.ts` | On-device garment cut-out: MediaPipe segmenter (model and runtime served from `public/segment/`), mask clean-up, 3:4 crop |
| `src/lib/webimage.ts`, `public/share-target.js` | Photos from shop websites: clipboard, image address, Android share target |
| `src/lib/local.ts` | IndexedDB: image cache, offline outbox, scan drafts |
| `src/state/app.ts` | App state, background sync loop, tagging queue |
| `src/ui/*` | Screens: wardrobe grid, scan/review, item editor, settings |

## Roadmap

- [x] Scan and catalogue the wardrobe from the phone
- [x] Save outfits
- [x] Luggage / packing lists
- [x] Duplicate warning and "Goes with" suggestions
- [x] Virtual try-on (fal.ai, Gemini)
- [ ] Outfit recommender (weather, occasion, what you've worn recently)
- [ ] Wear log ("worn today")
- [x] On-device garment recognition and background removal
