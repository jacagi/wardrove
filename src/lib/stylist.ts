// "Ask Claude": outfit ideas for a plan described in your own words, picked
// from your own wardrobe. Claude answers in a fixed JSON shape with garment
// ids; every id is checked against the wardrobe before anything is shown.
import Anthropic from '@anthropic-ai/sdk';
import { needsFixing, sortByLayer, LAUNDRY_LABELS, type Item, type Outfit } from './types';
import { wearStats, type WearStat } from './wears';
import type { Climate } from './dressMe';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['outfits', 'note'],
  properties: {
    outfits: {
      type: 'array',
      description: '1 to 3 outfits, best first.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'item_ids', 'why'],
        properties: {
          title: { type: 'string', description: 'A short name for the outfit, 2-5 words.' },
          item_ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Ids of the garments, exactly as listed in the wardrobe.',
          },
          why: {
            type: 'string',
            description: 'One or two sentences on why it works for the plan, naming the key pieces.',
          },
        },
      },
    },
    note: {
      type: 'string',
      description: 'Optional: something missing from the wardrobe for this plan, or a practical tip. "" if none.',
    },
  },
} as const;

const SYSTEM = `You are a personal stylist with access to one person's wardrobe. Suggest outfits made ONLY of garments from their wardrobe list, referring to them by their exact id.
Rules:
- An outfit is a top and bottoms (or a dress or suit), plus shoes; add a jacket or coat when the weather or the plan calls for it, and accessories (belt, socks…) when they help.
- Garments marked AWAY (in the wash, at the cleaner's, lent) or NEEDS REPAIR can't be worn: never use them unless the person asks for them by name.
- Match the plan's formality and the weather. Prefer pieces not worn lately; avoid repeating yesterday's pieces.
- When the person mentions a garment, build around it.
- Give up to 3 clearly different outfits. If nothing in the wardrobe suits the plan, say what's missing in the note.
- Be specific and brief. Write in the language the person used.`;

/** One line per garment: everything Claude needs to choose, nothing it doesn't. */
export function wardrobeLines(items: readonly Item[], wear: ReadonlyMap<string, WearStat>, today: string): string {
  return items
    .filter((i) => i.status === 'active')
    .map((i) => {
      const w = wear.get(i.id);
      const flags = [
        i.laundry ? `AWAY: ${LAUNDRY_LABELS[i.laundry].toLowerCase()}` : '',
        needsFixing(i.condition) ? 'NEEDS REPAIR' : '',
        i.letGo ? 'being let go' : '',
      ].filter(Boolean);
      return [
        i.id,
        i.name,
        `${i.category}/${i.subcategory}`,
        i.colors.join('+'),
        i.pattern !== 'solid' ? i.pattern : '',
        i.material,
        i.brand,
        `formality ${i.formality}/5`,
        `warmth ${i.warmth}/5`,
        i.seasons.join('+'),
        i.occasions.join('+'),
        i.tags.join('+'),
        w ? `worn ${w.count}x, last ${w.last}` : 'never worn',
        ...flags,
      ]
        .filter(Boolean)
        .join(' | ');
    })
    .join('\n')
    .concat(`\n(Today is ${today}.)`);
}

export interface StyledOutfit {
  title: string;
  why: string;
  pieces: Item[];
}

export interface StylistAnswer {
  outfits: StyledOutfit[];
  note: string;
  /** Ids Claude gave that aren't in the wardrobe (should be none). */
  unknown: string[];
}

/** Keep only real garments; drop outfits with fewer than two of them. */
export function readAnswer(raw: unknown, items: readonly Item[]): StylistAnswer {
  const byId = new Map(items.map((i) => [i.id, i]));
  const r = (raw ?? {}) as { outfits?: { title?: unknown; item_ids?: unknown; why?: unknown }[]; note?: unknown };
  const unknown: string[] = [];
  const outfits: StyledOutfit[] = [];
  for (const o of Array.isArray(r.outfits) ? r.outfits : []) {
    const ids = [
      ...new Set(Array.isArray(o.item_ids) ? o.item_ids.filter((x): x is string => typeof x === 'string') : []),
    ];
    const pieces = ids.map((id) => byId.get(id)).filter((i): i is Item => !!i);
    unknown.push(...ids.filter((id) => !byId.has(id)));
    if (pieces.length >= 2)
      outfits.push({
        title: String(o.title ?? '').trim() || 'Outfit',
        why: String(o.why ?? '').trim(),
        pieces: sortByLayer(pieces),
      });
  }
  return { outfits: outfits.slice(0, 3), note: typeof r.note === 'string' ? r.note.trim() : '', unknown };
}

export async function askStylist(opts: {
  apiKey: string;
  model: string;
  request: string;
  items: readonly Item[];
  wears: Parameters<typeof wearStats>[0];
  outfits: readonly Outfit[];
  climate?: Climate & { place?: string };
  today: string;
  signal?: AbortSignal;
}): Promise<StylistAnswer> {
  const client = new Anthropic({
    apiKey: opts.apiKey,
    // The key belongs to the person using this app on their own device.
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
  });
  const wear = wearStats(opts.wears);
  const saved = opts.outfits
    .filter((o) => o.itemIds.length)
    .slice(0, 30)
    .map((o) => `${o.name || 'Outfit'}: ${o.itemIds.join(', ')}`)
    .join('\n');
  const weather = opts.climate
    ? `Weather${opts.climate.place ? ` in ${opts.climate.place}` : ''} today: ${Math.round(opts.climate.low)}–${Math.round(
        opts.climate.high,
      )}°C, ${Math.round(opts.climate.rain)}% chance of rain.`
    : 'Weather: unknown.';
  const text = `<wardrobe>
${wardrobeLines(opts.items, wear, opts.today)}
</wardrobe>
${saved ? `<saved_outfits>\n${saved}\n</saved_outfits>\n` : ''}${weather}

The plan: ${opts.request.trim().slice(0, 1000)}`;

  // Server-side refusal fallback is available for Opus/Sonnet, not Haiku.
  const fallback = opts.model.startsWith('claude-haiku')
    ? {}
    : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

  const response = await client.beta.messages.create(
    {
      model: opts.model,
      max_tokens: 8000,
      ...fallback,
      system: SYSTEM,
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> },
      },
      messages: [{ role: 'user', content: text }],
    },
    { signal: opts.signal },
  );
  if (response.stop_reason === 'refusal')
    throw new Error('Claude declined this request. Try describing it differently.');
  if (response.stop_reason === 'max_tokens') throw new Error('Claude’s answer was cut off. Try again.');
  const out = response.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  return readAnswer(JSON.parse(out), opts.items);
}
