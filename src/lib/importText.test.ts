import { describe, expect, it } from 'vitest';
import { IMPORT_PROMPT, ImportError, looksLikeImport, parseImport } from './importText';

const block = `Here you go:

\`\`\`json
{"wardrove": 1, "items": [{
  "name": "Navy oxford shirt",
  "category": "Top",
  "subcategory": "oxford shirt",
  "colors": ["Navy Blue", "white", "neon"],
  "pattern": "solid",
  "material": "cotton",
  "brand": "Shopname",
  "fit": "slim",
  "seasons": ["spring", "fall"],
  "occasions": ["work", "casual"],
  "formality": 3,
  "warmth": "2",
  "tags": ["Preppy", "classic"],
  "link": "https://shop.example/p/oxford",
  "images": ["https://cdn.shop.example/oxford.jpg", "not a url", "https://cdn.shop.example/oxford-back.jpg"]
}]}
\`\`\`

Let me know if you want more.`;

describe('parseImport', () => {
  it('reads a Claude answer with text and code fences around it', () => {
    const [it0] = parseImport(block);
    expect(it0.fields).toMatchObject({
      name: 'Navy oxford shirt',
      category: 'top',
      colors: ['navy', 'white'],
      seasons: ['spring', 'autumn'],
      occasions: ['work', 'casual'],
      formality: 3,
      warmth: 2,
      fit: 'slim',
      tags: ['preppy', 'classic'],
      link: 'https://shop.example/p/oxford',
      needsReview: false,
    });
    expect(it0.images).toEqual(['https://cdn.shop.example/oxford.jpg', 'https://cdn.shop.example/oxford-back.jpg']);
  });

  it('accepts a bare object or an array, and typographic quotes', () => {
    expect(parseImport('{“name”: “Scarf”, “category”: “accessory”}')[0].fields.category).toBe('accessory');
    expect(parseImport('[{"name":"A"},{"name":"B","image":"https://x.example/b.png"}]').map((i) => i.images.length)).toEqual([0, 1]);
  });

  it('explains what went wrong', () => {
    expect(() => parseImport('hello')).toThrow(ImportError);
    expect(() => parseImport('{"name": "x",')).toThrow(/incomplete|not valid/);
    expect(() => parseImport('{"items": []}')).toThrow(/No items/);
  });

  it('recognises import text on the clipboard', () => {
    expect(looksLikeImport(block)).toBe(true);
    expect(looksLikeImport('https://shop.example/p/1')).toBe(false);
  });

  it('lists the allowed values in the prompt', () => {
    expect(IMPORT_PROMPT).toContain('light blue');
    expect(IMPORT_PROMPT).toContain('outerwear');
  });
});
