# Changelog

What changed, newest first. Details of each feature are in the [user guide](docs/user-guide.md).

## 2026-12-03

- **iPhone app** ([wardrove-app](https://github.com/jacagi/wardrove-app)): the same app as a
  native iPhone app built on GitHub and installed with AltStore; the cut-out and the live camera
  outline use Apple's subject detection there.
- **Wishlist with "Should I buy it?"**: add things you're thinking of buying (shop website, pasted
  image, photo); each gets a free verdict from your wardrobe (duplicates, what it goes with, new
  outfits, gaps it fills, cost per wear), and Claude can give a second opinion with outfits and a
  better alternative. *I bought it* moves it to the wardrobe.
- **Ask Claude** (Today tab): describe your plans in your own words and Claude picks up to three
  outfits from your wardrobe, knowing the weather, what's in the wash and what you wore lately;
  wear or save them. Only real garments are ever shown.
- **Re-classify with Claude**: on a garment, or the whole wardrobe at once, with a cost estimate
  and a field-by-field review of what changes.
- **Laundry**: clean / in the wash / at the cleaner's / lent (to whom) on each garment. Clothes
  that are away aren't suggested, bags and day plans warn about them, the wardrobe labels and
  filters them, and a basket on *Today* puts today's clothes in the wash and brings everything back
  with *All clean*.
- **Stats and cost per wear**: optional price and month bought on each garment; cost per wear on
  its page; a **Stats** page (overview, most worn, never worn and what it cost, best and worst cost
  per wear, by category, main colours, gaps) for this month, 3 months, this year or all time;
  currency in Settings. *Paste from Claude* also reads the price.
- **Today / Dress me**: the *Worn* tab becomes **Today**, with an outfit suggestion from your own
  clothes for today's weather (Open-Meteo, by location or city), the occasion, and what you wore
  lately. Keep a piece and shuffle around it, swap one piece, wear it (logged) or save it as an
  outfit, or pick one of two other ideas.
- **Wear log**: *Wear today* on garments and outfits (tap again to un-mark, Undo, or log another
  day), a month diary (now in the **Today** tab), *Never worn* / *Not worn in 3 months* filters, sorting
  by most / least / longest unworn, and wear counts on outfits. Stored in `wears.json`.

## 2026-12-02

- **Trip plan by day**: a *Days* tab in each bag to plan what you'll wear each day (several looks
  per day, outfits, "same as yesterday"), checked against the bag: clothes you'll wear but haven't
  packed (one tap to add them), days without shoes or a top, days not planned yet, and spares.
- **Smarter camera**: the outline follows the garment as you move; torch and zoom where the phone
  allows; full-resolution photos where the browser allows; a capture flash. Better first guess
  (tries other spots when the aimed one looks like floor or sofa), background colours that crept
  in are dropped, and the outline is snapped to the garment's real edge. Also for *Cut out* on
  existing photos.
- **Photos**: the 14 shop photos that still had their original background are cut out on white.
- **Tagging system**: tags in groups (style, role, feel, details, your own) with synonyms and typos
  corrected; garment types with one name per thing and suggestions; **Settings → Tags and types**
  to tidy up the wardrobe and rename, merge or remove a tag or type everywhere (with Undo). Claude
  uses the same lists and fixed formality/warmth scales.
- **Duplicate warning**: the same garment in another size (M and L) counts as a separate garment,
  not one more of the same.
- **Data clean-up** of the existing wardrobe: consistent types, new tags, recalibrated formality
  and warmth, occasions trimmed, spelling of materials and brands fixed.
- **Fix**: full-screen screens (photo editor, cut-out, camera, pickers, try-on) no longer let the
  page behind them scroll or show its scroll bar.
- **Photo editor**: Edit on any photo: rotate, flip, straighten, shape (3:4, square…), size and
  position (pinch and drag), brightness, contrast and colour.
- **Smart camera**: Wardrove's own camera outlines the garment live and cuts it out of the
  background on the phone (free, offline). Cut-out editor with Pick / Add / Remove, undo and
  preview. *Cut out* on any existing photo. Can be switched off in Settings → Camera.
- **Appearance**: dark mode (automatic or fixed), six accent colours, compact 3-column grid.
- **Try-on poses**: up to 8 photos of you to choose from when trying clothes on.
- **Virtual try-on** with your own fal.ai (Bria, FASHN) and Google Gemini keys, for a garment or a
  whole outfit; save or share the result.
- **Luggage**: clearer packing progress ("2 of 8 packed", "5 still to choose"), one-tap ticks,
  **Pack all** / **Unpack all** with Undo.
- **Bag requirements**: "5 × T-shirts" with one slot per garment, matching clothes only;
  "just a reminder" requirements (7 × Socks); removing one can be undone without a confirm dialog.

## 2026-12-01

- **Paste from clipboard**: start a new item from a copied photo, Claude answer, image address or
  product link.
- **Goes with**: rule-based pairing suggestions on each garment, ★ in the outfit picker.
- **Duplicate warning** when adding something you probably already own, with "count one more".
- **Bulk background cleaning** script for the data repo (two models combined, per-item options).
- **Quantity**: several identical units of one garment.
- **Keep or let go**: mark clothes to sell, donate or throw away; archive them when gone.
- **Condition**: good, worn, needs repair, at the tailor, with a note.
- **Luggage**: packing lists built from the wardrobe and outfits.
- **Paste from Claude**: let Claude fill in the details in the Claude app (no API key); add the
  photos yourself.
- **Outfits**: save combinations of garments, with photos.
- **Several photos per item**, chip-style tags.
- **iPhone-friendly** setup and photo flow.
- **Add from shop websites** without scanning (paste image, image address, Android share).
- **First version**: scan clothes with the phone, Claude fills in the details, everything is stored
  in a private GitHub repository; works offline.
