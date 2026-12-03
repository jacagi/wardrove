// Pure helpers to turn pending operations into data + file changes.

import type { FileChanges } from './github';
import type { PendingOp } from './local';
import type { Data } from './types';

export function applyOps(d: Data, ops: readonly PendingOp[]): Data {
  const items = new Map(d.wardrobe.items.map((i) => [i.id, i]));
  const outfits = new Map(d.outfits.outfits.map((o) => [o.id, o]));
  const bags = new Map(d.luggage.bags.map((b) => [b.id, b]));
  const wears = new Map((d.wears?.wears ?? []).map((w) => [w.id, w])); // older data has no wear log
  const deletedItems = new Set<string>();
  for (const op of ops) {
    switch (op.kind) {
      case 'upsert':
        items.set(op.item.id, op.item);
        deletedItems.delete(op.item.id);
        break;
      case 'delete':
        items.delete(op.id);
        deletedItems.add(op.id);
        break;
      case 'outfit-upsert':
        outfits.set(op.outfit.id, op.outfit);
        break;
      case 'outfit-delete':
        outfits.delete(op.id);
        break;
      case 'bag-upsert':
        bags.set(op.bag.id, op.bag);
        break;
      case 'bag-delete':
        bags.delete(op.id);
        break;
      case 'wear-upsert':
        wears.set(op.wear.id, op.wear);
        break;
      case 'wear-delete':
        wears.delete(op.id);
        break;
    }
  }
  // A deleted garment disappears from every outfit that used it.
  if (deletedItems.size) {
    for (const [id, o] of outfits) {
      if (o.itemIds.some((i) => deletedItems.has(i)))
        outfits.set(id, { ...o, itemIds: o.itemIds.filter((i) => !deletedItems.has(i)) });
    }
    for (const [id, b] of bags) {
      const inSlots = b.requirements.some((q) => q.slots.some((sl) => sl.itemId && deletedItems.has(sl.itemId)));
      const inDays = b.days.some((d) => d.looks.some((l) => l.itemIds.some((i) => deletedItems.has(i))));
      if (inSlots || inDays || b.entries.some((e) => deletedItems.has(e.itemId)))
        bags.set(id, {
          ...b,
          entries: b.entries.filter((e) => !deletedItems.has(e.itemId)),
          days: b.days.map((d) => ({
            ...d,
            looks: d.looks.map((l) => ({ ...l, itemIds: l.itemIds.filter((i) => !deletedItems.has(i)) })),
          })),
          requirements: b.requirements.map((q) => ({
            ...q,
            slots: q.slots.map((sl) =>
              sl.itemId && deletedItems.has(sl.itemId) ? { itemId: null, packed: false } : sl,
            ),
          })),
        });
    }
    // …and from the wear log (a look with nothing left is dropped).
    for (const [id, w] of wears) {
      if (!w.itemIds.some((i) => deletedItems.has(i))) continue;
      const itemIds = w.itemIds.filter((i) => !deletedItems.has(i));
      if (itemIds.length) wears.set(id, { ...w, itemIds });
      else wears.delete(id);
    }
  }
  return {
    wardrobe: { version: 1, items: [...items.values()] },
    outfits: { version: 1, outfits: [...outfits.values()] },
    luggage: { version: 1, bags: [...bags.values()] },
    wears: { version: 1, wears: [...wears.values()] },
  };
}

export function filesForOps(ops: readonly PendingOp[]): FileChanges {
  const files: FileChanges = {};
  for (const op of ops) {
    if (op.kind === 'upsert' || op.kind === 'outfit-upsert') {
      for (const p of op.removed ?? []) files[p] = null;
      if (op.kind === 'upsert') {
        if (op.photo) files[op.item.photo] = op.photo;
        if (op.thumb) files[op.item.thumb] = op.thumb;
      }
      for (const [p, blob] of Object.entries(op.files ?? {})) files[p] = blob;
    } else if (op.kind === 'delete' || op.kind === 'outfit-delete') {
      for (const p of op.paths) files[p] = null;
    }
  }
  return files;
}

export function commitMessage(ops: readonly PendingOp[], before: Data): string {
  const known = new Set([...before.wardrobe.items.map((i) => i.id), ...before.outfits.outfits.map((o) => o.id)]);
  const added: string[] = [];
  const updated: string[] = [];
  let removed = 0;
  let removedOutfits = 0;
  const bagNames: string[] = [];
  let removedBags = 0;
  // Looks logged and then undone in the same batch never reach the repo: don't mention them.
  const newWears = new Map<string, string>();
  let removedWears = 0;
  for (const op of ops) {
    if (op.kind === 'wear-upsert') newWears.set(op.wear.id, op.wear.date);
    else if (op.kind === 'wear-delete') {
      if (!newWears.delete(op.id)) removedWears++;
    }
    else if (op.kind === 'delete') removed++;
    else if (op.kind === 'outfit-delete') removedOutfits++;
    else if (op.kind === 'bag-delete') removedBags++;
    else if (op.kind === 'bag-upsert') bagNames.push(op.bag.name || 'bag');
    else {
      const id = op.kind === 'upsert' ? op.item.id : op.outfit.id;
      const name = op.kind === 'upsert' ? op.item.name || op.item.id : `outfit "${op.outfit.name || op.outfit.id}"`;
      if (known.has(id)) updated.push(name);
      else {
        added.push(name);
        known.add(id);
      }
    }
  }
  const parts: string[] = [];
  const list = (names: string[]) =>
    names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
  if (added.length) parts.push(`Add ${list(added)}`);
  if (updated.length) parts.push(`Update ${list([...new Set(updated)])}`);
  if (removed) parts.push(`Remove ${removed} item${removed > 1 ? 's' : ''}`);
  if (removedOutfits) parts.push(`Remove ${removedOutfits} outfit${removedOutfits > 1 ? 's' : ''}`);
  if (bagNames.length) parts.push(`Update luggage "${[...new Set(bagNames)].join('", "')}"`);
  if (removedBags) parts.push(`Remove ${removedBags} bag${removedBags > 1 ? 's' : ''}`);
  const wornDays = [...new Set(newWears.values())].sort();
  if (wornDays.length) parts.push(`Log worn ${wornDays.join(', ')}`);
  if (removedWears) parts.push(`Remove ${removedWears} worn look${removedWears > 1 ? 's' : ''}`);
  return parts.join('; ') || 'Update wardrobe';
}
