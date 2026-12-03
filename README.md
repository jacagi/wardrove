# Wardrove

Scan your clothes with your phone and keep an organised wardrobe. Claude fills in the details of
each garment, and everything is stored as plain files in **your own private GitHub repository**.

**App:** <https://jacagi.github.io/wardrove/> (installable on the home screen, works offline)

## What it does

- **Add clothes fast**: a smart camera that outlines the garment and removes the background on the
  phone; batches from your photo library; paste from the clipboard; product photos from shop
  websites; or let Claude fill in details in the Claude app, with no API key.
- **Clean photos**: several photos per garment, cut-out, and a simple editor (rotate, straighten,
  crop, light).
- **Organise**: search and filters, a tag system (style, role, feel, details) with one-tap
  tidy-up and re-classifying with Claude, favourites, quantities, condition (needs repair, at the
  tailor), clothes to sell or donate, duplicate warning, "goes with" suggestions.
- **Wishlist**: things you're thinking of buying, each with a "should I buy it?" check against
  what you own (and a second opinion from Claude).
- **Outfits**: save combinations, with photos of you wearing them.
- **Luggage**: packing lists with requirements ("5 × T-shirts"), reminders, packing progress, and a
  day-by-day plan of what to wear that tells you what you haven't packed yet.
- **Today**: an outfit suggestion from your clothes for today's weather and occasion, rotating
  what you haven't worn lately; keep a piece, shuffle, swap. Or **Ask Claude** in your own words
  ("dinner somewhere nice tonight") and it picks from your wardrobe.
- **Wear log and stats**: one tap to log what you wore, a month diary, never-worn / most-worn
  filters, cost per wear, a stats page (wardrobe value, most and never worn, gaps), and laundry
  status so suggestions skip what's in the wash.
- **Virtual try-on**: see a garment or an outfit on you (fal.ai or Google Gemini, your own keys).
- **Your data**: JSON + JPEGs in a private repo, with full git history. Saves made offline are
  synced later. Dark mode and accent colours.

## iPhone app

Besides the web app, Wardrove can run as a native iPhone app (same features, plus Apple's own
on-device "lift subject" cut-out), built from this code by
[jacagi/wardrove-app](https://github.com/jacagi/wardrove-app) on GitHub and installed with
AltStore, with no Mac or paid developer account. See that repo's README.

## Documentation

| | |
| --- | --- |
| [User guide](docs/user-guide.md) | How to use every feature, by task |
| [Data format](docs/data-format.md) | What's in the data repo and how to edit it by hand |
| [Development](docs/development.md) | Building, testing, deploying, how it works, source map |
| [Changelog](CHANGELOG.md) | What changed and when |

## Quick start

### 1. Turn on GitHub Pages (hosts the app)

In **this** repo: *Settings → Pages → Build and deployment → Source: **GitHub Actions***. Every
push to `master` then builds and deploys the app to `https://<your-user>.github.io/wardrove/`.

### 2. Create a token for the data repo

Your clothes live in a separate **private** repo (default name `wardrove-data`; it can be empty,
the app sets it up on first run). Create a
[fine-grained personal access token](https://github.com/settings/personal-access-tokens/new):

- **Repository access**: *Only select repositories* → `wardrove-data`
- **Permissions → Repository permissions → Contents**: *Read and write*
- Any expiration you're comfortable with (you can paste a new token in Settings later).

### 3. (Optional) Keys for the AI features

- **Anthropic** (auto-tagging): <https://console.anthropic.com/settings/keys>. About 1–2 cents per
  photo with Claude Opus 5.5; Sonnet or Haiku (in Settings) are cheaper. Without a key you fill in
  details by hand or use *Paste from Claude*.
- **fal.ai** and/or **Google Gemini** (virtual try-on): see the
  [user guide](docs/user-guide.md#7-virtual-try-on).

### 4. Open the app on your phone

**On iPhone, add it to the home screen first, then connect.** In Safari open the app, tap Share →
*Add to Home Screen*, open Wardrove from the new icon, and enter the owner, the repo and the token
(plus the Anthropic key if you have one), then tap **Connect**. iOS gives home-screen apps their
own storage, separate from Safari, and doesn't clear it like it does for websites.

> Tokens and keys are stored only in that phone's browser storage. They are never committed and are
> sent only to the services they belong to. See [Privacy and costs](docs/user-guide.md#9-privacy-and-costs).

## Roadmap

Done: scanning and tagging, outfits, luggage, condition and let go, quantities, duplicate warning,
goes with, virtual try-on, appearance, smart camera with cut-out, photo editor, tag system,
trip plan by day, wear log, outfit suggestions for today's weather, stats and cost per wear, laundry status, Ask Claude, re-classifying with Claude, wishlist.

Ideas being considered:

- [ ] Packing suggestions for a trip from the destination's weather
- [ ] Recreate a look from a photo with your own clothes
