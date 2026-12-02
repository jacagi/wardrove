// Calling the try-on services from the browser with the user's own keys.
//   fal.ai: Bria (several garments at once) and FASHN (one garment per call)
//   Google Gemini API: whole outfit in one image

import { blobToBase64 } from '../bytes';
import { CATEGORY_LABELS } from '../types';
import { TryOnError, dressingOrder, garmentKind, type EngineId, type Garment, type TryOnInput } from './types';

export interface TryOnKeys {
  fal: string;
  gemini: string;
  geminiModel: string;
}

export interface TryOnResult {
  image: Blob;
  /** Garments that this engine could not put on (e.g. shoes with FASHN). */
  skipped: Garment[];
}

type Status = (text: string) => void;

export async function runTryOn(
  engine: EngineId,
  input: TryOnInput,
  keys: TryOnKeys,
  onStatus: Status = () => {},
): Promise<TryOnResult> {
  if (!input.garments.length) throw new TryOnError('Nothing to try on.');
  if (engine === 'gemini') return gemini(input, keys, onStatus);
  if (!keys.fal.trim()) throw new TryOnError('Add your fal.ai key in Settings first.');
  return engine === 'bria' ? bria(input, keys.fal, onStatus) : fashn(input, keys.fal, onStatus);
}

// ---------------------------------------------------------------------------
// fal.ai

async function falClient(key: string) {
  const { createFalClient } = await import('@fal-ai/client');
  // The key is the user's own and never leaves their device except to fal.ai.
  return createFalClient({ credentials: key.trim(), suppressLocalCredentialsWarning: true });
}

type Fal = Awaited<ReturnType<typeof falClient>>;

/** Upload a photo for the model to read; fal deletes it after an hour. */
const upload = (fal: Fal, blob: Blob) => fal.storage.upload(blob, { lifecycle: { expiresIn: '1h' } });

async function describeFalError(e: unknown): Promise<string> {
  const { ApiError, ValidationError } = await import('@fal-ai/client');
  if (e instanceof ValidationError) {
    const detail = (e.body as { detail?: { msg?: string }[] } | undefined)?.detail?.[0]?.msg;
    return `fal.ai could not use these photos${detail ? `: ${detail}` : '.'}`;
  }
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403) return 'fal.ai rejected the key. Check it in Settings.';
    if (e.status === 402) return 'Your fal.ai account is out of credit. Top it up at fal.ai.';
    if (e.status === 429) return 'fal.ai is busy or rate-limited. Try again in a minute.';
    return `fal.ai error ${e.status}: ${e.message}`;
  }
  return (e as Error)?.message ?? String(e);
}

async function download(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new TryOnError(`Could not download the result (${res.status}).`);
  return res.blob();
}

async function bria(input: TryOnInput, key: string, onStatus: Status): Promise<TryOnResult> {
  const fal = await falClient(key);
  const ordered = dressingOrder(input.garments);
  const use = ordered.slice(0, 3);
  try {
    onStatus('Uploading photos…');
    const person = await upload(fal, input.person);
    const garments = await Promise.all(use.map((g) => upload(fal, g.image)));
    onStatus('Trying it on…');
    const res = await fal.subscribe('bria/fibo-edit-1.5/virtual-try-on', {
      input: {
        person_image_url: person,
        garment_image_urls: garments,
        instruction: `The garments are: ${use.map((g) => g.item.name || CATEGORY_LABELS[g.item.category]).join(', ')}.`,
      },
      onQueueUpdate: (u) => onStatus(u.status === 'IN_QUEUE' ? 'Waiting in line…' : 'Trying it on…'),
    });
    const data = res.data as { image?: { url?: string }; images?: { url?: string }[] };
    const url = data.image?.url ?? data.images?.[0]?.url;
    if (!url) throw new TryOnError('fal.ai returned no image.');
    return { image: await download(url), skipped: ordered.slice(3) };
  } catch (e) {
    if (e instanceof TryOnError) throw e;
    throw new TryOnError(await describeFalError(e));
  }
}

async function fashn(input: TryOnInput, key: string, onStatus: Status): Promise<TryOnResult> {
  const fal = await falClient(key);
  const ordered = dressingOrder(input.garments);
  const wearable = ordered.filter((g) => garmentKind(g.item.category));
  const skipped = ordered.filter((g) => !garmentKind(g.item.category));
  if (!wearable.length) throw new TryOnError('“Best quality” only does tops, bottoms and dresses. Try “Whole outfit”.');
  try {
    onStatus('Uploading photos…');
    let person = await upload(fal, input.person);
    let result: Blob | undefined;
    for (const [i, g] of wearable.entries()) {
      const kind = garmentKind(g.item.category)!;
      const step = wearable.length > 1 ? ` (${i + 1} of ${wearable.length}: ${g.item.name})` : '';
      onStatus(`Trying it on…${step}`);
      const res = await fal.subscribe('fal-ai/fashn/tryon/v1.6', {
        input: {
          model_image: person,
          garment_image: await upload(fal, g.image),
          category: kind === 'bottom' ? 'bottoms' : kind === 'full' ? 'one-pieces' : 'tops',
          mode: 'balanced',
          garment_photo_type: 'auto',
          output_format: 'jpeg',
          num_samples: 1,
        },
        onQueueUpdate: (u) => onStatus(u.status === 'IN_QUEUE' ? `Waiting in line…${step}` : `Trying it on…${step}`),
      });
      const url = (res.data as { images?: { url?: string }[] }).images?.[0]?.url;
      if (!url) throw new TryOnError('fal.ai returned no image.');
      // The result becomes the photo for the next garment.
      person = url;
      if (i === wearable.length - 1) result = await download(url);
    }
    return { image: result!, skipped };
  } catch (e) {
    if (e instanceof TryOnError) throw e;
    throw new TryOnError(await describeFalError(e));
  }
}

// ---------------------------------------------------------------------------
// Google Gemini API

function geminiPrompt(garments: Garment[]): string {
  const list = garments
    .map((g, i) => {
      const it = g.item;
      const what = [it.colors.join('/'), it.subcategory || CATEGORY_LABELS[it.category].toLowerCase()].filter(Boolean).join(' ');
      return `Image ${i + 2}: ${it.name || what}${it.name && what ? ` (${what})` : ''}`;
    })
    .join('\n');
  return `Virtual try-on.
Image 1 is a photo of a person. The other images are clothing items from their wardrobe:
${list}

Create a single photorealistic image of the same person from image 1 wearing all of these items together as one outfit.
Keep the person's face, hair, body shape, skin tone, pose and the background exactly as in image 1.
Keep every garment true to its photo: same colour, pattern, print, logo, material and fit. Replace whatever the person wears in those places; keep everything else as it is.
Show the full body, with natural lighting. Return only the image.`;
}

async function gemini(input: TryOnInput, keys: TryOnKeys, onStatus: Status): Promise<TryOnResult> {
  if (!keys.gemini.trim()) throw new TryOnError('Add your Gemini API key in Settings first.');
  const garments = dressingOrder(input.garments).slice(0, 8);
  const skipped = dressingOrder(input.garments).slice(8);
  onStatus('Preparing photos…');
  const image = async (b: Blob) => ({ inline_data: { mime_type: b.type || 'image/jpeg', data: await blobToBase64(b) } });
  const body = {
    contents: [
      {
        role: 'user',
        parts: [{ text: geminiPrompt(garments) }, await image(input.person), ...(await Promise.all(garments.map((g) => image(g.image))))],
      },
    ],
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '3:4' } },
  };
  onStatus('Trying it on…');
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(keys.geminiModel)}:generateContent?key=${encodeURIComponent(keys.gemini.trim())}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    );
  } catch {
    throw new TryOnError('Could not reach Google (offline?).');
  }
  type Part = { text?: string; inlineData?: { data?: string; mimeType?: string }; inline_data?: { data?: string; mime_type?: string } };
  const json = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; status?: string };
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string; content?: { parts?: Part[] } }[];
  };
  if (!res.ok) {
    if (res.status === 400 && /api key/i.test(json.error?.message ?? '')) throw new TryOnError('Google rejected the Gemini key. Check it in Settings.');
    if (res.status === 403) throw new TryOnError('This Gemini key cannot use that model. Check it in Settings.');
    if (res.status === 429) throw new TryOnError('Gemini quota reached. Check billing at aistudio.google.com or try later.');
    throw new TryOnError(`Gemini error ${res.status}: ${json.error?.message ?? res.statusText}`);
  }
  if (json.promptFeedback?.blockReason)
    throw new TryOnError(`Gemini declined these photos (${json.promptFeedback.blockReason.toLowerCase()}). Try another photo.`);
  const cand = json.candidates?.[0];
  const part = cand?.content?.parts?.find((p) => p.inlineData?.data || p.inline_data?.data);
  const data = part?.inlineData?.data ?? part?.inline_data?.data;
  if (!data) {
    const why = cand?.finishReason && cand.finishReason !== 'STOP' ? ` (${cand.finishReason.toLowerCase().replace(/_/g, ' ')})` : '';
    const text = cand?.content?.parts?.find((p) => p.text)?.text;
    throw new TryOnError(`Gemini did not return an image${why}.${text ? ` It said: “${text.slice(0, 160)}”` : ''}`);
  }
  const mime = part?.inlineData?.mimeType ?? part?.inline_data?.mime_type ?? 'image/png';
  const { base64ToBytes } = await import('../bytes');
  return { image: new Blob([base64ToBytes(data)], { type: mime }), skipped };
}
