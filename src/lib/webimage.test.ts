import { describe, expect, it } from 'vitest';
import { downloadImage, extractUrl, isHttpUrl, WebImageError } from './webimage';
import { normalizeItem } from './types';

describe('extractUrl', () => {
  it('finds the link inside shared text', () => {
    expect(extractUrl('Look at this jacket https://shop.example/p/jacket-123?c=navy, nice!')).toBe(
      'https://shop.example/p/jacket-123?c=navy',
    );
    expect(extractUrl('no link here')).toBeUndefined();
    expect(extractUrl(undefined)).toBeUndefined();
  });

  it('validates web addresses', () => {
    expect(isHttpUrl('https://a.b/c.jpg')).toBe(true);
    expect(isHttpUrl(' http://a.b ')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('shop.com/x')).toBe(false);
  });
});

describe('downloadImage', () => {
  const respond = (body: string, type: string, status = 200) =>
    (async () => new Response(body, { status, headers: { 'content-type': type } })) as unknown as typeof fetch;

  it('returns the image when the site allows it', async () => {
    const blob = await downloadImage('https://cdn.example/a.jpg', respond('jpegdata', 'image/jpeg'));
    expect(await blob.text()).toBe('jpegdata');
  });

  it('explains when the site blocks downloads (CORS shows up as a network error)', async () => {
    const blocked = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await expect(downloadImage('https://shop.example/a.jpg', blocked)).rejects.toMatchObject({ kind: 'blocked' });
  });

  it('falls back to the image proxy when the shop blocks downloads', async () => {
    const seen: string[] = [];
    const f = (async (u: string) => {
      seen.push(u);
      if (!u.startsWith('https://wsrv.nl/')) throw new TypeError('Failed to fetch');
      return new Response('proxied', { headers: { 'content-type': 'image/jpeg' } });
    }) as unknown as typeof fetch;
    const blob = await downloadImage('https://shop.example/a b.jpg', f);
    expect(await blob.text()).toBe('proxied');
    expect(seen[1]).toBe('https://wsrv.nl/?url=https%3A%2F%2Fshop.example%2Fa%20b.jpg');
  });

  it('rejects web pages and HTTP errors', async () => {
    await expect(downloadImage('https://shop.example/p/1', respond('<html>', 'text/html'))).rejects.toMatchObject({
      kind: 'not-image',
    });
    await expect(downloadImage('https://shop.example/x.jpg', respond('', 'text/plain', 404))).rejects.toBeInstanceOf(
      WebImageError,
    );
  });
});

describe('item link', () => {
  it('keeps the product link and defaults it for old items', () => {
    expect(normalizeItem({ id: 'a', link: 'https://shop.example/p/1' })?.link).toBe('https://shop.example/p/1');
    expect(normalizeItem({ id: 'b' })?.link).toBe('');
  });
});
