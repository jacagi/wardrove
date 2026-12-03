# Data format

Everything Wardrove knows lives in your private data repository (default name `wardrove-data`)
as plain JSON and JPEG files, with full git history. Nothing else is stored anywhere except caches
on your phone.

```
wardrobe.json        # every garment
outfits.json         # saved outfits
luggage.json         # packing lists (bags)
wears.json           # wear log: what you wore on which day
photos/<id>.jpg      # main photo of a garment, max 1600 px
photos/<id>-<rand>.jpg   # extra photos (back, label, cut-out original, edited copies…)
photos/fit-<id>-<rand>.jpg  # outfit photos
thumbs/…             # a 480 px thumbnail for every photo, same name
README.md
```

Each save is one commit ("Add Navy oxford shirt", "Update luggage "Lisbon weekend""). Saves
made offline are queued on the phone and committed together when it's back online. The app only
rewrites the JSON files that changed.

**Editing by hand is fine.** The app ignores unknown fields, fills in missing ones with defaults,
and drops values it doesn't recognise. Keep the `id`s and photo paths stable: outfits and bags
refer to garments by `id`. The vocabularies below are defined in
[`src/lib/types.ts`](../src/lib/types.ts), which is the source of truth for the schema.

## `wardrobe.json`

```json
{
  "version": 1,
  "items": [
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
      "price": 39.95,
      "bought": "2026-10",
      "laundry": "",
      "laundrySince": "",
      "laundryNote": "",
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
  ]
}
```

| Field | Values |
| --- | --- |
| `id` | `YYYY-MM-DD-<8 hex>` (date added + random) |
| `category` | `top`, `bottom`, `outerwear`, `dress`, `suit`, `shoes`, `bag`, `accessory`, `activewear`, `sleepwear`, `swimwear`, `underwear` |
| `subcategory` | Free text ("t-shirt", "chinos", "chelsea boots") |
| `colors` | Main colour first, from: black, white, grey, charcoal, navy, blue, light blue, teal, green, olive, khaki, beige, cream, brown, tan, red, burgundy, pink, purple, yellow, orange, gold, silver, multicolor |
| `pattern` | `solid`, `striped`, `checked`, `plaid`, `dotted`, `floral`, `graphic`, `logo`, `camo`, `animal`, `textured`, `other` |
| `fit` | `""`, `slim`, `regular`, `relaxed`, `oversized` |
| `quantity` | Identical units owned (≥ 1) |
| `seasons` | `spring`, `summer`, `autumn`, `winter` |
| `occasions` | `casual`, `work`, `smart`, `formal`, `sport`, `outdoor`, `party`, `lounge`, `travel` |
| `formality` | 1 (very casual) – 5 (formal) |
| `warmth` | 1 (very light) – 5 (very warm) |
| `status` | `active`, `archived` (gone, kept for history) or `wish` (on the wishlist, not bought yet) |
| `condition` / `damage` | `good`, `worn`, `needs-repair`, `at-repair` / free-text note |
| `letGo` | `""` (keep), `sell`, `donate`, `discard` |
| `photo`, `thumb`, `extraPhotos` | The main photo is the one shown in the grid |
| `price` | What one unit cost, in the currency chosen in Settings; `0` = not known |
| `bought` | Month bought, `YYYY-MM`, or `""` |
| `laundry` | `""` (clean), `wash`, `cleaner`, `lent`; with `laundrySince` (YYYY-MM-DD) and, when lent, `laundryNote` (who has it) |
| `needsReview` | `true` for items saved with *Save all* and not checked yet |

## `outfits.json`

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

`itemIds` refer to garments in `wardrobe.json`. `photos` are optional photos of the outfit being
worn (or saved try-on results), as `{ photo, thumb }` pairs.

## `luggage.json`

```json
{
  "version": 1,
  "bags": [
    {
      "id": "bag-2026-12-02-3c4d5e6f",
      "name": "Lisbon weekend",
      "startDate": "2026-12-12",
      "endDate": "2026-12-14",
      "notes": "Dinner on Saturday is smart",
      "requirements": [
        {
          "id": "req-1",
          "label": "T-shirts",
          "category": "top",
          "match": "tshirt",
          "slots": [
            { "itemId": "2026-12-01-1a2b3c4d", "packed": true },
            { "itemId": null, "packed": false }
          ]
        },
        { "id": "req-2", "label": "Socks", "category": "", "match": "", "slots": [{ "itemId": null, "packed": false }], "soft": true, "packed": false }
      ],
      "entries": [{ "itemId": "2026-12-01-9c8d7e6f", "qty": 1, "packed": false }],
      "extras": [{ "id": "x-1", "text": "Charger", "packed": false }],
      "days": [
        {
          "id": "day-1",
          "note": "Museum, dinner at 9",
          "looks": [
            { "id": "look-1", "label": "", "itemIds": ["2026-12-01-1a2b3c4d", "2026-12-01-9c8d7e6f"] },
            { "id": "look-2", "label": "Evening", "itemIds": ["2026-12-01-9c8d7e6f"] }
          ]
        }
      ],
      "createdAt": "2026-12-02T08:00:00.000Z",
      "updatedAt": "2026-12-02T08:00:00.000Z"
    }
  ]
}
```

- `requirements`: "N × something". `category` and `match` (a word the garment's type must contain)
  decide which clothes are offered. Each unit is a slot; `itemId: null` means "still to choose".
  With `soft: true` it's *just a reminder*: no garments, one `packed` tick for the whole line.
- `entries`: garments added directly (or from an outfit), with a quantity.
- `extras`: anything that isn't clothing.
- `days`: the optional day-by-day plan. Day N is `startDate` + N−1 when the trip has dates; each
  day has a note and one or more looks (`label` is empty for a single look) listing garment `id`s.

## `wears.json`

```json
{
  "version": 1,
  "wears": [
    {
      "id": "wear-2026-12-03-4d5e6f7a",
      "date": "2026-12-03",
      "itemIds": ["2026-12-01-1a2b3c4d", "2026-12-01-9c8d7e6f"],
      "outfitId": "fit-2026-12-01-5e6f7a8b",
      "createdAt": "2026-12-03T08:12:00.000Z"
    }
  ]
}
```

One entry per look worn: the local `date` (YYYY-MM-DD), the garments, and the outfit if it was a
saved one (`""` otherwise). Several entries can share a date (changing for the evening); a garment
worn twice on one day counts as one wear. Entries are kept oldest first, so each day appends to the
end of the file. Deleting a garment removes it from the log.

## Photos

All photos are JPEG. The main photo is at most 1600 px on its long edge, thumbnails 480 px. Photos
from the smart camera's cut-out, the [bulk cleaning script](development.md#cleaning-photo-backgrounds-in-bulk)
and the photo editor are new files: the original is kept as an extra photo (cut-outs) or deleted
(edits replace the photo, but stay in git history).
