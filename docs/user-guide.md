# Wardrove user guide

How to use the app, by task. Setup is in the [README](../README.md#quick-start).

- [1. Adding clothes](#1-adding-clothes)
  - [Smart camera](#smart-camera) · [Photos you already have](#photos-you-already-have) ·
    [Paste from the clipboard](#paste-from-the-clipboard) · [From a shop website](#from-a-shop-website) ·
    [Paste from Claude (no API key)](#paste-from-claude-no-api-key)
  - [Reviewing new clothes](#reviewing-new-clothes) · [Duplicate warning](#duplicate-warning) ·
    [Scanning tips](#scanning-tips)
- [2. Photos](#2-photos)
  - [Several photos per item](#several-photos-per-item) · [Cut out](#cut-out) · [Edit](#edit)
- [3. Your wardrobe](#3-your-wardrobe)
  - [Search and filters](#search-and-filters) · [Types and tags](#types-and-tags) · [Several of the same](#several-of-the-same) ·
    [Condition](#condition) · [Keep or let go](#keep-or-let-go) · [Goes with](#goes-with)
  - [Wishlist: should I buy it?](#wishlist-should-i-buy-it)
- [4. Outfits](#4-outfits)
- [5. Luggage](#5-luggage) · [Plan the trip day by day](#plan-the-trip-day-by-day)
- [6. Today and the wear log](#6-today-and-the-wear-log)
  - [What to wear today](#what-to-wear-today) · [Ask Claude](#ask-claude) · [Wear log](#wear-log) · [Laundry](#laundry) ·
    [Stats and cost per wear](#stats-and-cost-per-wear)
- [7. Virtual try-on](#7-virtual-try-on)
- [8. Settings](#8-settings)
- [9. Privacy and costs](#9-privacy-and-costs)

---

## 1. Adding clothes

### Smart camera

The round camera button (or **Take photo** on the Scan screen) opens Wardrove's own camera. It
recognises the piece of clothing in front of it and **outlines it live**, following it as you
move the phone (the dot shows where it's looking). If it picks the wrong thing (the sofa instead
of the jumper), tap the garment: the dot stays where you tapped.

- **Torch** (lightning icon) and **zoom** (1× / 2× / 3×) appear when your phone lets web apps
  control them.
- Photos are taken at the camera's full resolution where the browser allows it.

After the shutter, the **cut-out editor** opens with its best guess. If the spot you aimed at
looks like floor or sofa (it runs off the edges of the photo), it tries a few other spots and picks
the one that looks most like a garment. It also drops bits of background that crept in (sofa
showing between a sleeve and the body), and snaps the outline to the garment's real edge.

After the shutter, the **cut-out editor** opens:

- **Pick**: tap the garment to select it.
- **Add**: tap a part that is missing (a sleeve, a strap).
- **Remove**: tap something that should not be there (a bit of sofa or floor).
- **Undo** and **Preview** (shows exactly what will be saved: the garment on white, framed 3:4).

**Use cut-out** saves the cut-out as the main photo and keeps the original as the second photo.
**Keep original** skips it. The camera stays open so you can go through a pile of clothes; the
counter at the bottom left ("3 to review") takes you to the review screen.

- **Cut-out on/off** (top right) turns the outline and cut-out on or off (remembered). To skip
  Wardrove's camera altogether, turn off **Settings → Camera → Smart camera**: the button then
  opens the iPhone camera directly.
- **iPhone** (bottom right) takes one photo with the iPhone camera, e.g. for its HDR or portrait
  lenses.
- It runs entirely on the phone: free, private, works offline. The recogniser downloads once
  (about 10 MB) the first time.
- In the **iPhone app** ([wardrove-app](https://github.com/jacagi/wardrove-app)), the outline and
  the cut-out use Apple's own subject detection (the one behind "lift subject" in Photos, iOS 17+)
  instead, which is noticeably cleaner; nothing to download.
- It works best with the garment on a background of a different colour. For the most precise
  results on many photos at once, see [bulk background cleaning](development.md#cleaning-photo-backgrounds-in-bulk).

### Photos you already have

**+ → From gallery** picks one or more photos from your library. Each photo becomes a new item;
with several, Claude tags them all in the background and you can use **Save all**.

### Paste from the clipboard

Copied a photo somewhere (Photos, Safari, Instagram, WhatsApp…)? Tap **+ → Paste from clipboard**
(or **Paste** on the Scan screen). On iPhone, also tap the small "Paste" bubble iOS shows.

- Several copied photos become several items.
- A copied **Claude answer** is imported (see [Paste from Claude](#paste-from-claude-no-api-key)).
- An **image address** is downloaded (when the site allows it).
- A **product page link** opens *From a shop website* with the link filled in.
- With a keyboard, Cmd/Ctrl+V on the main and Scan screens does the same.

Tip: iPhone's Photos app can lift a garment off its background (press and hold it, then
**Copy**). Pasting that gives you a clean photo straight away.

### From a shop website

For clothes you bought online, without photographing them. Tap **+ → From a shop website**:

1. *(Optional)* paste the **product link**. It's saved with the item, and Claude uses it as a hint
   (shop URLs usually contain the product name and brand).
2. Add the **photo**:
   - **Paste image**: on the shop page, press and hold the product photo, tap **Copy**, then go
     back to Wardrove and tap *Paste image* (and the "Paste" bubble on iPhone).
   - **Choose from photos**: a saved image or a screenshot of the product.
   - **Image address**: press and hold the photo, *Copy image address*, paste it. Only works when
     the shop allows other sites to download its images; otherwise the app says to use Paste image.
   - **Android only**: install Wardrove to the home screen, then in Chrome *Share* the product
     photo (or the page) to **Wardrove**. iOS doesn't let web apps appear in the share sheet.

Product photos often show a model wearing a whole outfit: Claude is told to describe only the
product being sold.

### Paste from Claude (no API key)

Let Claude fill in the details in the **Claude app**, which is included in your plan, instead of
paying for the API:

1. **+ → Paste from Claude chat → Copy instructions for Claude**. Paste them into a Claude chat,
   or better, once into a Claude **Project's instructions**.
2. Send Claude a product link (or several, a screenshot, or a photo of the garment).
3. Copy Claude's answer, go back to Wardrove and tap **Paste answer**.

The items appear on the review screen with everything filled in, marked *Needs a photo*. Add the
photos yourself: take one, pick one, or copy one from the shop page (there's an *Open product page*
button) and use *Paste image*.

### Reviewing new clothes

New photos land on the **Scan** screen ("To review"). With an Anthropic key, Claude fills in the
name, category, colours, pattern, material, brand, fit, seasons, occasions, formality, warmth and
tags. Open each one to check and correct it:

- **Save**, or **Save & scan next** (opens the camera for the next garment).
- **Save all** saves every ready item at once. Those are marked **?** ("needs review") so you can
  go through them later (*Filters → Needs review*).
- Adding more photos during review (back, care label) makes Claude look again: a photo of the label
  can fill in brand, material and size.
- **Discard** (bin, top right) drops the scan.

### Duplicate warning

When you add a garment, the review screen compares it with your wardrobe: same category, a similar
type (t-shirt = tee, jumper = sweater, trainers = sneakers…) and the same main colour. If it's
the same brand, pattern and size (or no size is set), it's
probably the same garment: it says *Looks like you already have this* and offers **Same item:
count one more**, which raises the existing item's *How many?* instead of adding a copy. Every
garment's page also lists *Similar in your wardrobe*.

### Scanning tips

- One garment per photo, laid flat on a bed or the floor, or hanging on a door.
- A background of a different colour than the garment helps the cut-out (dark clothes on a light
  sheet, light clothes on a dark floor).
- Good, even light gives truer colours.

---

## 2. Photos

### Several photos per item

The strip under the photo shows all of an item's photos. **+ Add** adds more (back, care label, a
detail) from the camera, your library, or by pasting. Tap a thumbnail to view it, **Make main** to
use it in the grid, or the bin to remove it. The main photo is the one shown in the grid.

### Cut out

**Cut out** on any photo (an item, or a scan in review) opens the
[cut-out editor](#smart-camera) for that photo. The cut-out becomes the main photo and the
original stays as the second one.

### Edit

**Edit** on any photo (an item, a scan in review, or an outfit) opens the photo editor:

- **Frame**: rotate left/right, flip, shape (Original, 3:4, Square, 4:3), **Size** (zoom in, or
  below 100% to shrink the photo inside a white border), **Straighten** (±15°, with a grid).
  Drag the photo to move it, pinch to resize; **Centre** puts it back in the middle.
- **Light**: brightness, contrast and colour. Tap a value to reset it.

**Save photo** replaces that photo with the edited copy. On an item or outfit, press **Save
changes** to keep it (like any other change). **Reset** undoes everything in the editor.

---

## 3. Your wardrobe

### Search and filters

The main screen shows your clothes as a grid, newest first, with category tabs (All, Tops,
Bottoms, Outerwear…). The header counts items and pieces.

- **Search** matches name, type, brand, material, colours, tags and notes.
- **Filters**: colours, seasons, occasions, condition, tags, *♥ Favourites*, *Needs review*,
  *To let go* and *Archived*.
- Shortcuts appear above the grid when something needs attention: "N items to fix", "N items to
  sell, donate or throw away", "N scanned photos waiting for review".
- **Favourite** (at the bottom of a garment's details) puts a ♥ on it.

### Types and tags

Every garment has a **type** (what it is: t-shirt, chinos, sneakers) and **tags** (what it's like).
Keeping both consistent is what makes search, filters, the duplicate warning and *Goes with* work.

**Type**: the field suggests the names your wardrobe already uses for that category, plus common
ones. If you type a synonym or a typo ("khakis", "t-shrit"), it offers a one-tap fix ("Use
“chinos”"). Details don't belong in the type: "embroidered t-shirt" becomes type *t-shirt* + tag
*embroidered*.

**Tags** come in groups (tap **Browse all tags** to see them all):

| Group | Tags |
| --- | --- |
| Style (the look) | classic, minimal, preppy, streetwear, sporty, elegant, rugged, workwear, vintage, nautical, bohemian, edgy, techwear |
| Role (how you use it) | basic, statement, layering, everyday, special occasion |
| Feel (how it wears) | cozy, lightweight, soft, structured, stretchy, waterproof, breathable |
| Details (what stands out) | embroidered, ribbed, quilted, hooded, zip-up, collared, distressed, cropped, pleated, faded |
| Your tags | any other word you add (e.g. *gift*) |

Type a tag and press **Add** (or Enter), or tap a suggestion; tap × to remove one. Synonyms and
typos are corrected ("cosy" → *cozy*). Words that already have their own field aren't tags:
"casual" or "smart casual" go to **Occasions**, "summer" to **Seasons**, and colours, patterns and
fits are left out. Filter by tag under *Filters → Tags*.

**Settings → Tags and types** (or *Manage* next to Tags in the filters) shows every tag and type
with how many garments use it:

- **Tidy up** lists garments with misspelt or duplicate types, or tags that repeat another field,
  with the exact changes. **Apply** one by one or **Apply all**.
- Tap a **tag** to rename it, merge it into another (type an existing name) or remove it from every
  garment. Tap a **type** to rename or merge it (types that look misspelt have a ⚠). Every change
  can be undone from the bar at the bottom.

**Re-classify with Claude**: on a garment's page, **Re-classify** asks Claude to look at its photos
again (up to three), with what you wrote as a hint (name, brand, size, notes). The changes it
suggests are listed field by field (*Type: khakis → chinos*), ticked except the name; untick what
you disagree with and **Use**: they go into the form, and you press **Save changes**. To do the
whole wardrobe (or a selection), use **Settings → Tags and types → Re-classify with Claude**: it
shows the estimated cost first (about 3–4 cents per garment with Opus 5.5), works three at a time
in the background (Stop / Continue), then lets you review each garment or **Apply all ticked
changes**. It never blanks a field Claude couldn't read, and never touches price, condition,
laundry, notes or photos.

Claude uses the same lists when tagging new clothes (and reuses the types and tags you already
have), with fixed scales for **formality** (1 gym/lounge · 2 everyday casual · 3 smart casual ·
4 business · 5 formal) and **warmth** (1 hot weather only … 5 heavy winter).

### Several of the same

If you own identical units of something (a pack of socks, three plain white t-shirts), keep them
as one item and set **How many?** on its page. The grid shows ×3, the header counts pieces, and
bags warn when you pack more than you own. A Claude answer for a "5-pack" comes in with quantity 5.

### Condition

Every garment has a **condition**: *Good*, *Worn*, *Needs repair* or *At the tailor*, plus a short
note on what's wrong ("missing button").

- Garments that need fixing get a wrench badge and a "N items to fix" shortcut.
- The garment's page shows the problem with quick **At the tailor** and **Fixed** buttons.
- Outfits and bags flag pieces that need repair or are at the tailor.

### Keep or let go

Mark garments you want to get rid of as **To sell**, **To donate** or **To throw away**
(*Keep or let go?* on the garment's page). They get a red strip in the grid and their own
shortcut. Once it's gone, tap **Gone**: it's archived (hidden, but kept in the history and in old
outfits). **Keep it** clears the plan.

### Goes with

Every garment's page has a **Goes with** section: pieces from other categories that pair well with
it, best first. It uses simple styling rules, no AI:

- formality close enough (sneakers still go with chinos);
- at least one season in common;
- colours: neutrals and denim go with anything, classic pairs score higher (blue + brown,
  green + beige, navy + white…), clashing bright colours are left out;
- at most one busy pattern (no stripes with checks);
- pieces already combined in one of your outfits rank first (★);
- anything that needs repair, is at the tailor or is marked to let go is skipped.

---

### Wishlist: should I buy it?

The **Wishlist** (gift icon, top right) is for things you're thinking of buying. Add one **From a
shop website**, by **Paste image** (copy the product photo first) or from a **Photo**: it goes
through the same review as new clothes (Claude fills in the details, add the price), then
**Save to wishlist**. Wishes stay out of your wardrobe, suggestions, stats and bags.

Every wish gets a quick, free verdict (**Good buy**, **Think it over** or **Probably skip**), shown
on its tile. Open it for the reasons:

- whether you already own something like it (or the same thing);
- how many of your clothes it goes with, and about how many new outfits it would make;
- gaps it fills (a rain jacket, smart shoes…), or that you already have many of that type;
- what it would cost per wear if you wore it twice a month for a year;
- the pieces it goes with, as thumbnails.

**Ask Claude** (with your Anthropic key) gives a second opinion that also looks at what you
actually wear: a verdict, the bottom line, reasons for and against, up to two outfits with your
clothes, and what to buy instead if it's a skip. Add a note first if it helps ("for a wedding in
June", "my budget is tight").

When you buy it, tap **I bought it**: it moves into your wardrobe with this month as the purchase
date.

## 4. Outfits

Switch to **Outfits** at the top and tap **+** (or **Create outfit with this** on a garment):

1. **Choose pieces** (search and category tabs). The picker shows ★ on pieces that go with what
   you've already picked, lists them first, and dims the ones that clash. Pieces are laid out
   head to toe.
2. Seasons and occasions are pre-filled from what the pieces have in common.
3. Optionally add a name (one is suggested), photos of you wearing it, tags and notes.

Each garment's page lists the outfits that use it. Deleting a garment removes it from its outfits;
archived garments stay, marked "archived".

---

## 5. Luggage

The **Luggage** tab holds packing lists. Tap **+** to make a bag (name, optional dates, or start
from a copy of an earlier bag). Inside a bag:

- **Add clothes** searches your wardrobe; **Add an outfit** adds an outfit's pieces. Clothes are
  grouped head to toe; − / + change quantities.
- **What to pack**: requirements like *5 × T-shirts* or *2 × Trousers & jeans* (presets or your
  own label). Each one gets a button per unit: tap an empty one to choose a garment (only matching
  clothes are offered, with *Show all clothes* as a fallback), or *Choose N at once*. Tap a filled
  one to mark it packed, change it or empty it. A "!" warns when a garment is used more times than
  you own it.
- **Just a reminder**: for things you don't want to pick one by one (*7 × Socks*), a single line
  to tick. Switch a requirement between *pick each one* and *just a reminder* at any time (while
  nothing is chosen in it). Removing a requirement can be undone.
- **Other things**: a free list (charger, passport, toiletries…).
- **Packing**: tap the box (or the circle on a garment's photo) to mark it packed. The bar shows
  **"2 of 8 packed"** (what is actually going in the bag) and **"5 still to choose"** (empty
  slots). **Pack all** ticks everything, **Unpack all** resets the bag for the trip home (both with
  Undo), and *Hide packed* shows what's left.
- **Notes** for the trip (weather, dress code).

Changes save as you go. Deleting a garment also removes it from your bags.

### Plan the trip day by day

The **Days** tab of a bag is for planning what you'll wear each day, so you know whether you're
really missing something.

1. Tap **Plan N days** (one per date of the trip; without dates, **Add the first day**).
2. For each day, **Choose clothes** (the picker stars pieces that go with what you've picked), wear
   a saved **Outfit**, or **Same as day N** to repeat yesterday's jeans. Add a note for the day's
   plans ("museum, dinner at 9").
3. **+ Add a look** when you change during the day (evening, gym…). Name it, or remove it.

The check at the top compares the plan with the bag:

- **Garments you'll wear that aren't in the bag**: they're marked with a dashed border and "!" in
  the plan. **Add them to the bag** puts each one into a matching empty slot of a requirement
  ("5 × T-shirts") or on the clothes list (with Undo).
- **Days missing an essential**: "Day 2 (evening): no shoes". A look needs a top, bottoms (a dress
  or suit covers both) and shoes.
- **Days with nothing planned yet**, and clothes in the bag that no day uses (spares, or forgotten
  in the plan).

Wearing the same garment on several days is fine: it only needs to be packed once. Socks and
underwear are best kept as *just a reminder* requirements on the packing list.

---

## 6. Today and the wear log

### What to wear today

The **Today** tab suggests an outfit from your own clothes. It's rule-based (no AI, free) and uses:

- **the weather**: today's high, low and chance of rain where you are. Tap **Use my location** or
  type your city once (from Open-Meteo, free; only a rounded location is sent). Cold days get a
  coat, mild ones an optional jacket, rainy ones a layer (waterproof if you have one), hot ones no
  knits. Without a location it goes by the season.
- **the occasion**: Casual, Work, Smart, Formal, Sport… (remembered).
- **what goes together**: the same rules as *Goes with* (formality, colours, patterns, seasons), and
  pieces you've combined in your outfits.
- **what you wore lately**: yesterday's clothes go to the back, forgotten ones come forward.
- It leaves out clothes that need repair, are at the tailor or are marked to let go.

On the suggestion:

- **Keep** (padlock) a piece you want to wear; **Shuffle** finds a new outfit around it.
- **Swap** (arrows) one piece for the next best that goes with the rest.
- **Wear this** logs it in your wear log; **Save** adds it to your outfits.
- **Other ideas** shows two alternatives; tap one to use it.
- A short line says why: "A light layer for 9–16° · Take an umbrella · Navy jumper not worn for
  3+ weeks".

### Ask Claude

Below the suggestion, **Ask Claude** takes your plans in your own words: "dinner somewhere nice
tonight", "job interview tomorrow", "something with the green khakis", or tap one of the ideas.
Claude gets your wardrobe as text (types, colours, formality, warmth, tags, when each piece was
last worn, what's in the wash or needs repair), your saved outfits and today's weather, and
answers with up to three outfits, why they work, and a tip or what's missing.

Every garment it names is checked against your wardrobe, so you only see real clothes with your own
photos. **Wear this** logs an outfit, **Save** adds it to your outfits.

It uses your Anthropic key and the model in **Settings → AI tagging**: a few cents per question
with Claude Opus 5.5, about half with Sonnet 5.5, a fraction of a cent with Haiku 5.5.

### Wear log

Keep track of what you actually wear, with one tap and no selfies.

- **Wear today** on a garment's page logs it as worn today; on an outfit's page, **Wearing it
  today** logs the whole outfit. The line next to it says how often and when it was last worn
  ("Worn 5 times · last 3 days ago"). Tap **Worn today** again to un-mark it; every log has Undo.
- **Another day…** logs a past day (pick the date, then **Log**).
- Below the suggestion, the **Today** tab is your diary: a month calendar with a thumbnail of what you wore each day
  (+1 when you changed during the day). Tap a day to see its looks, remove one, or **Log clothes** /
  **Log an outfit** for that day. It also links to the garments you've never worn.
- In the wardrobe, **Filters → Worn** shows *Never worn* or *Not worn in 3 months*, and **Sort**
  orders by *Most worn*, *Least worn* or *Longest unworn* (tiles then show "Worn 5× · 3 days ago").
- Outfit cards show how many times you've worn them.

Several looks on the same day count as one wear per garment. The log is saved in `wears.json` in
your data repo.

### Laundry

Every garment has a **Laundry** switch on its page: **Clean**, **Wash** (in the wash), **Cleaner**
(at the dry cleaner's) or **Lent** (with who you lent it to). It saves right away and shows since
when ("In the wash since 2 days ago").

- Clothes that aren't clean aren't suggested on *Today* (a line says how many were left out).
- Bags and day plans warn when something you'll wear or pack is in the wash or away.
- In the wardrobe they get a small "In the wash" / "Lent" label, and **Filters → Laundry** shows
  *Only what's here* or *In the wash or away*.
- The **Laundry** card on the *Today* tab is the basket: **Put today's clothes in the wash** (what
  you logged as worn today), **All clean** when the washing is done (dry cleaning and lent things
  stay out), and **Back** for each thing at the cleaner's or lent. All with Undo.

A garment with several identical units (socks) has one status for all of them.

### Stats and cost per wear

Add what you paid under **Price** on a garment (and optionally the month you **Bought** it). Its
page then shows the **cost per wear**: the price divided by the days you've worn it ("€8 per wear";
for something never worn, the full price "so far"). For several identical units the price is per
unit, and the cost per wear uses all of them.

The **Stats** button (chart icon, top right of the main screens) shows, for *This month*,
*3 months*, *This year* or *All time*:

- **Overview**: garments and pieces, the wardrobe's value (and how many have no price), days logged,
  and the share of your clothes you actually wore.
- **Most worn**: the top five, with how many days.
- **Never worn**: how many, what they cost you, and a link to see them in the wardrobe.
- **Cost per wear**: best value and the pieces costing the most per wear (all time).
- **By category**: how much of each category you wore in the period.
- **Main colours** of your wardrobe.
- **Gaps**: missing basics, like smart shoes, a warm coat or a rain jacket, or many tops for few
  bottoms.

The currency is set in **Settings → Prices** (it only changes how prices are shown).

## 7. Virtual try-on

See a garment or a whole outfit on you before wearing it. It uses your own keys for two services
that charge per image (Wardrove itself is free):

| Option | Service | Price (approx.) | Good for |
| --- | --- | --- | --- |
| **Quick** | fal.ai: Bria virtual try-on | $0.04 per image | Up to 3 pieces at once, cheapest |
| **Best quality** | fal.ai: FASHN v1.6 | $0.075 per piece | Tops, bottoms, dresses; keeps logos and prints best |
| **Whole outfit** | Google Gemini (Nano Banana 2 / 2.1) | $0.03–0.07 per image | Everything in one image, shoes and accessories too |

Setup (once), in **Settings**:

1. **Your try-on photos**: full-body photos of you, facing the camera, in fitted clothes. Up to 8
   poses; tap one to make it the default. They stay on your phone (not saved to GitHub).
2. **fal.ai key** from <https://fal.ai/dashboard/keys> (needs credit; the key needs no special
   permissions) and/or **Gemini API key** from <https://aistudio.google.com/apikey> (image output
   needs billing enabled).

Then tap **Try it on** on a garment, or **Try on this outfit** on an outfit, pick a pose and an
option. Save the result to the garment's or outfit's photos, share it, or try again. Photos
uploaded to fal.ai expire after one hour.

---

## 8. Settings

- **Sync**: the pill at the top shows *Synced*, *Saving N…* or *N not synced* (offline or an error). Changes are queued on the
  phone and pushed to GitHub in the background, several at a time in one commit; nothing is lost
  offline. Settings shows the last commit.
- **Prices**: the currency for prices and cost per wear (per device).
- **Appearance** (per device): theme (Automatic / Light / Dark), accent colour (Forest, Navy,
  Terracotta, Plum, Rose, Graphite) and grid size (Comfortable, 2 columns, or Compact, 3 columns).
- **Camera**: switch the smart camera on or off.
- **GitHub storage**: owner, repository and token.
- **AI tagging**: Anthropic API key and model (Opus 5.5 best, Sonnet 5.5 cheaper, Haiku 5.5
  cheapest).
- **Virtual try-on**: fal.ai and Gemini keys, Gemini model, your try-on photos.
- **Data**: *Export wardrobe.json*, *Clear image cache* (photos are downloaded again when needed),
  *Disconnect this device* (removes the keys and local data from this phone; GitHub is untouched).

---

## 9. Privacy and costs

| What | Where it goes | Cost |
| --- | --- | --- |
| Your clothes (details + photos) | Your private `wardrove-data` GitHub repo | Free |
| Tokens and API keys | Only this phone's browser storage, never committed | – |
| Auto-tagging and re-classifying | A small copy of each photo to Anthropic (your key) | ~1–4 cents per garment with Opus, less with Sonnet/Haiku |
| Ask Claude, and *Should I buy it?* with Claude | Your wardrobe as text, saved outfits, the weather and your question to Anthropic (your key) | A few cents per question with Opus |
| Smart camera, cut-out, photo editor, Goes with, duplicates, outfit suggestions | Nothing leaves the phone | Free |
| Weather for *Today* | A rounded location (about 1 km) to Open-Meteo | Free |
| Paste from Claude | Whatever you send in the Claude app | Included in your Claude plan |
| Virtual try-on | Your photo + garment photos to fal.ai or Google (your keys) | See the table above |
| Try-on photos of you | Only this phone | – |
