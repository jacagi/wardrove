export function normalizeTag(t: string): string {
  return t.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 30);
}

/** All tags in use, most frequent first. */
export function tagsByUse(items: { tags: string[] }[]): string[] {
  const counts = new Map<string, number>();
  for (const i of items) for (const t of i.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}
