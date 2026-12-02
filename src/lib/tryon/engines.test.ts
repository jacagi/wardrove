import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blankItem, type Item } from '../types';
import { dressingOrder, garmentKind } from './types';

// A fake fal.ai client: records uploads and calls, returns an image URL.
const calls: { endpoint: string; input: Record<string, unknown> }[] = [];
const uploads: Blob[] = [];
vi.mock('@fal-ai/client', () => {
  class ApiError extends Error {
    status: number;
    body: unknown;
    constructor({ message, status, body }: { message: string; status: number; body?: unknown }) {
      super(message);
      this.status = status;
      this.body = body;
    }
  }
  class ValidationError extends ApiError {}
  return {
    ApiError,
    ValidationError,
    createFalClient: (cfg: { credentials: string }) => ({
      storage: {
        upload: async (b: Blob) => {
          uploads.push(b);
          return `https://v3.fal.media/files/upload-${uploads.length}.jpg`;
        },
      },
      subscribe: async (endpoint: string, opts: { input: Record<string, unknown> }) => {
        if (cfg.credentials === 'bad') throw new ApiError({ message: 'Unauthorized', status: 401 });
        calls.push({ endpoint, input: opts.input });
        return endpoint.startsWith('bria')
          ? { data: { image: { url: 'https://v3.fal.media/files/result-bria.jpg' } } }
          : { data: { images: [{ url: `https://v3.fal.media/files/result-${calls.length}.jpg` }] } };
      },
    }),
  };
});

const item = (id: string, patch: Partial<Item>): Item => ({ ...blankItem(id), name: id, ...patch });
const g = (i: Item) => ({ item: i, image: new Blob([i.id], { type: 'image/jpeg' }) });
const tee = item('Navy tee', { category: 'top', subcategory: 't-shirt', colors: ['navy'] });
const jeans = item('Jeans', { category: 'bottom' });
const coat = item('Coat', { category: 'outerwear' });
const shoes = item('Sneakers', { category: 'shoes' });
const person = new Blob(['me'], { type: 'image/jpeg' });
const keys = { fal: 'key:secret', gemini: 'AIza-test', geminiModel: 'gemini-3.1-flash-image' };

let fetched: { url: string; body?: string }[] = [];
beforeEach(() => {
  calls.length = 0;
  uploads.length = 0;
  fetched = [];
  vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
    fetched.push({ url, body: init?.body });
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      return new Response(
        JSON.stringify({
          candidates: [
            { finishReason: 'STOP', content: { parts: [{ text: 'Here you go' }, { inlineData: { mimeType: 'image/png', data: btoa('PNGDATA') } }] } },
          ],
        }),
        { status: 200 },
      );
    }
    return new Response(`downloaded ${url}`, { status: 200, headers: { 'content-type': 'image/jpeg' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('dressing order', () => {
  it('puts bottoms on before tops and outerwear last', () => {
    expect(dressingOrder([g(coat), g(tee), g(shoes), g(jeans)]).map((x) => x.item.id)).toEqual(['Jeans', 'Navy tee', 'Coat', 'Sneakers']);
    expect(garmentKind('shoes')).toBeNull();
  });
});

describe('runTryOn', () => {
  it('Bria: one call with up to 3 garments', async () => {
    const { runTryOn } = await import('./engines');
    const r = await runTryOn('bria', { person, garments: [g(coat), g(tee), g(jeans), g(shoes)] }, keys);
    expect(calls).toHaveLength(1);
    expect(calls[0].endpoint).toBe('bria/fibo-edit-1.5/virtual-try-on');
    expect((calls[0].input.garment_image_urls as string[]).length).toBe(3);
    expect(calls[0].input.person_image_url).toMatch(/^https:\/\/v3\.fal\.media\//);
    expect(r.skipped.map((x) => x.item.id)).toEqual(['Sneakers']);
    expect(await r.image.text()).toContain('result-bria');
  });

  it('FASHN: one garment at a time, each result feeding the next', async () => {
    const { runTryOn } = await import('./engines');
    const r = await runTryOn('fashn', { person, garments: [g(tee), g(shoes), g(jeans)] }, keys);
    expect(calls.map((c) => [c.endpoint, c.input.category])).toEqual([
      ['fal-ai/fashn/tryon/v1.6', 'bottoms'],
      ['fal-ai/fashn/tryon/v1.6', 'tops'],
    ]);
    expect(calls[1].input.model_image).toBe('https://v3.fal.media/files/result-1.jpg');
    expect(r.skipped.map((x) => x.item.id)).toEqual(['Sneakers']);
    expect(await r.image.text()).toContain('result-2');
  });

  it('Gemini: one request with the person and all garments', async () => {
    const { runTryOn } = await import('./engines');
    const r = await runTryOn('gemini', { person, garments: [g(tee), g(jeans), g(shoes)] }, keys);
    expect(fetched[0].url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent?key=AIza-test',
    );
    const body = JSON.parse(fetched[0].body!);
    const parts = body.contents[0].parts;
    expect(parts[0].text).toMatch(/Virtual try-on/);
    expect(parts[0].text).toContain('Navy tee');
    expect(parts.filter((p: { inline_data?: unknown }) => p.inline_data)).toHaveLength(4);
    expect(body.generationConfig.responseModalities).toEqual(['TEXT', 'IMAGE']);
    expect(r.image.type).toBe('image/png');
    expect(await r.image.text()).toBe('PNGDATA');
  });

  it('explains missing keys, rejected keys and refusals', async () => {
    const { runTryOn } = await import('./engines');
    await expect(runTryOn('bria', { person, garments: [g(tee)] }, { ...keys, fal: '' })).rejects.toThrow(/fal\.ai key/);
    await expect(runTryOn('bria', { person, garments: [g(tee)] }, { ...keys, fal: 'bad' })).rejects.toThrow(/rejected the key/);
    await expect(runTryOn('fashn', { person, garments: [g(shoes)] }, keys)).rejects.toThrow(/Whole outfit/);
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [] } }] }), { status: 200 }),
    );
    await expect(runTryOn('gemini', { person, garments: [g(tee)] }, keys)).rejects.toThrow(/did not return an image \(image safety\)/);
  });
});
