// Auto-tag a garment photo with Claude (vision + structured output).
// Runs directly from the phone with the user's own API key.

import Anthropic from '@anthropic-ai/sdk';
import { blobToBase64 } from './bytes';
import { FORMALITY_GUIDE, WARMTH_GUIDE, cleanSuggestion, tagGuide, typeGuide } from './vocab';
import {
  CATEGORIES,
  COLOR_NAMES,
  FITS,
  OCCASIONS,
  PATTERNS,
  SEASONS,
  type Item,
} from './types';

export type TagResult = Pick<
  Item,
  | 'name'
  | 'category'
  | 'subcategory'
  | 'colors'
  | 'pattern'
  | 'material'
  | 'brand'
  | 'fit'
  | 'seasons'
  | 'occasions'
  | 'formality'
  | 'warmth'
  | 'tags'
  | 'size'
> & { isGarment: boolean };

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'is_garment',
    'name',
    'category',
    'subcategory',
    'colors',
    'pattern',
    'material',
    'brand',
    'fit',
    'seasons',
    'occasions',
    'formality',
    'warmth',
    'tags',
    'size',
  ],
  properties: {
    is_garment: {
      type: 'boolean',
      description: 'False if the photo shows no clothing, shoes, bag or accessory.',
    },
    name: {
      type: 'string',
      description: 'Short catalogue name, 2-5 words, e.g. "Navy oxford shirt".',
    },
    category: { type: 'string', enum: [...CATEGORIES] },
    subcategory: {
      type: 'string',
      description: 'Garment type in lowercase, no colour or details, e.g. "oxford shirt", "chelsea boots" (see the type rules).',
    },
    colors: {
      type: 'array',
      items: { type: 'string', enum: COLOR_NAMES },
      description: '1-3 colours, dominant first.',
    },
    pattern: { type: 'string', enum: [...PATTERNS] },
    material: {
      type: 'string',
      description: 'Likely main material (e.g. "cotton", "wool", "denim", "leather"); "" if unclear.',
    },
    brand: {
      type: 'string',
      description: 'Brand if a logo or label is clearly readable or the product URL makes it clear, else "".',
    },
    fit: { type: 'string', enum: [...FITS], description: '"" if not applicable or unclear.' },
    seasons: {
      type: 'array',
      items: { type: 'string', enum: [...SEASONS] },
      description: 'Seasons this item is comfortable to wear in.',
    },
    occasions: {
      type: 'array',
      items: { type: 'string', enum: [...OCCASIONS] },
      description: 'Occasions it suits.',
    },
    formality: {
      type: 'integer',
      enum: [1, 2, 3, 4, 5],
      description: 'See the formality scale in the instructions.',
    },
    warmth: {
      type: 'integer',
      enum: [1, 2, 3, 4, 5],
      description: 'See the warmth scale in the instructions.',
    },
    size: {
      type: 'string',
      description: 'Size only if printed on a visible label (e.g. "M", "42", "32/34"), else "".',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: '2-4 lowercase tags, from the tag list in the instructions when possible.',
    },
  },
} as const;

const PROMPT = `You are cataloguing a personal wardrobe. The photo shows ONE garment, pair of shoes, bag or accessory (it may be on a hanger, laid flat, or worn).
Describe that single main item for the catalogue. Be accurate about colour despite lighting; pick the closest colours from the allowed list.
Category guide: top = shirts, t-shirts, knitwear, sweatshirts, hoodies; outerwear = coats, jackets, blazers worn as jackets, gilets; bottom = trousers, jeans, shorts, skirts; suit = matching suit pieces photographed together; accessory = belts, ties, scarves, hats, jewellery, watches, sunglasses, socks.`;

interface PromptOptions {
  link?: string;
  fromWeb?: boolean;
  photoCount: number;
  /** Types and tags already used in the wardrobe, so Claude reuses them. */
  knownTypes?: string[];
  knownTags?: string[];
  /** What the owner already wrote about this garment (re-classifying). */
  hint?: string;
}

function buildPrompt(opts: PromptOptions): string {
  let text = `${PROMPT}

${typeGuide(opts.knownTypes)}

${tagGuide(opts.knownTags)}

${FORMALITY_GUIDE}

${WARMTH_GUIDE}`;
  if (opts.hint) {
    text += `

The owner already described this garment (written by hand: it may be incomplete or wrong; keep facts you can't see, like the brand or size, unless the photos show otherwise):
${opts.hint.slice(0, 1500)}`;
  }
  if (opts.photoCount > 1) {
    text += `

The ${opts.photoCount} photos all show the SAME single item from different angles (front, back, details, care or size label). The first photo is the main one. Read any labels for brand, material and size.`;
  }
  if (opts.fromWeb || opts.link) {
    text += `

This is a product photo from an online shop. If a model is wearing a whole outfit, describe only the product being sold (usually the most prominent item; the product URL below can tell you which one).`;
  }
  if (opts.link) {
    // Only the URL text is given (it is not fetched): shop URLs usually contain the product name and brand.
    text += `
Product page URL: ${opts.link.slice(0, 500)}
Use it to help identify the product type, colour and brand (the shop's own brand counts when the URL makes it clear).`;
  }
  return text;
}

export function describeTagError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Invalid Anthropic API key (check Settings).';
  if (e instanceof Anthropic.PermissionDeniedError)
    return 'This Anthropic API key is not allowed to use the selected model.';
  if (e instanceof Anthropic.RateLimitError) return 'Anthropic rate limit hit. Try again in a minute.';
  if (e instanceof Anthropic.BadRequestError) return `Claude rejected the request: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach Claude (offline?).';
  if (e instanceof Anthropic.APIError) return `Claude error ${e.status ?? ''}: ${e.message}`;
  return (e as Error)?.message ?? String(e);
}

export async function tagPhoto(
  images: Blob[],
  opts: {
    apiKey: string;
    model: string;
    signal?: AbortSignal;
    link?: string;
    fromWeb?: boolean;
    knownTypes?: string[];
    knownTags?: string[];
    hint?: string;
  },
): Promise<TagResult> {
  if (!images.length) throw new Error('No photo to analyse.');
  const client = new Anthropic({
    apiKey: opts.apiKey,
    // The key belongs to the person using this app on their own device.
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
  });

  // Server-side refusal fallback is available for Opus/Sonnet, not Haiku.
  const fallback = opts.model.startsWith('claude-haiku')
    ? {}
    : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

  const response = await client.beta.messages.create(
    {
      model: opts.model,
      max_tokens: 8000,
      ...fallback,
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> },
      },
      messages: [
        {
          role: 'user',
          content: [
            ...(await Promise.all(
              images.map(async (image) => ({
                type: 'image' as const,
                source: {
                  type: 'base64' as const,
                  media_type: 'image/jpeg' as const,
                  data: await blobToBase64(image),
                },
              })),
            )),
            { type: 'text', text: buildPrompt({ ...opts, photoCount: images.length }) },
          ],
        },
      ],
    },
    { signal: opts.signal },
  );

  if (response.stop_reason === 'refusal') {
    throw new Error('Claude declined to describe this photo. Fill the details in manually.');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new Error('Claude response was cut off. Try again.');
  }
  const text = response.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  const raw = JSON.parse(text) as Record<string, unknown>;

  const pick = <T extends string>(v: unknown, allowed: readonly T[]) =>
    (Array.isArray(v) ? v : []).filter((x): x is T => (allowed as readonly unknown[]).includes(x));

  // Same clean-up rules as the wardrobe's tidy-up (canonical type, clean tags).
  return cleanSuggestion(
    {
    isGarment: raw.is_garment !== false,
    name: String(raw.name ?? '').trim(),
    category: (CATEGORIES as readonly unknown[]).includes(raw.category)
      ? (raw.category as Item['category'])
      : 'top',
    subcategory: String(raw.subcategory ?? '').trim(),
    colors: [...new Set(pick(raw.colors, COLOR_NAMES))].slice(0, 3),
    pattern: (PATTERNS as readonly unknown[]).includes(raw.pattern)
      ? (raw.pattern as Item['pattern'])
      : 'solid',
    material: String(raw.material ?? '').trim(),
    brand: String(raw.brand ?? '').trim(),
    fit: (FITS as readonly unknown[]).includes(raw.fit) ? (raw.fit as Item['fit']) : '',
    seasons: [...new Set(pick(raw.seasons, SEASONS))],
    occasions: [...new Set(pick(raw.occasions, OCCASIONS))],
    formality: Math.min(5, Math.max(1, Number(raw.formality) || 2)),
    warmth: Math.min(5, Math.max(1, Number(raw.warmth) || 3)),
    size: String(raw.size ?? '').trim().slice(0, 20),
    tags: (Array.isArray(raw.tags) ? raw.tags : [])
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.toLowerCase().trim())
      .filter(Boolean),
    },
    5,
  );
}

/** Fill in AI suggestions, except for fields the user already edited. */
export function applyTags(item: Item, t: TagResult, touched: readonly string[] = []): Item {
  const out: Item = { ...item, needsReview: true };
  const fields = [
    'name',
    'category',
    'subcategory',
    'colors',
    'pattern',
    'material',
    'brand',
    'fit',
    'seasons',
    'occasions',
    'formality',
    'warmth',
    'tags',
    'size',
  ] as const;
  for (const f of fields) {
    if (!touched.includes(f)) (out as unknown as Record<string, unknown>)[f] = t[f];
  }
  return out;
}
