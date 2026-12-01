// Pure helpers to turn pending operations into a wardrobe + file changes.

import type { FileChanges } from './github';
import type { PendingOp } from './local';
import type { Wardrobe } from './types';

export function applyOps(w: Wardrobe, ops: readonly PendingOp[]): Wardrobe {
  const items = new Map(w.items.map((i) => [i.id, i]));
  for (const op of ops) {
    if (op.kind === 'upsert') items.set(op.item.id, op.item);
    else items.delete(op.id);
  }
  return { version: 1, items: [...items.values()] };
}

export function filesForOps(ops: readonly PendingOp[]): FileChanges {
  const files: FileChanges = {};
  for (const op of ops) {
    if (op.kind === 'upsert') {
      for (const p of op.removed ?? []) files[p] = null;
      if (op.photo) files[op.item.photo] = op.photo;
      if (op.thumb) files[op.item.thumb] = op.thumb;
      for (const [p, blob] of Object.entries(op.files ?? {})) files[p] = blob;
    } else {
      for (const p of op.paths) files[p] = null;
    }
  }
  return files;
}

export function commitMessage(ops: readonly PendingOp[], before: Wardrobe): string {
  const known = new Set(before.items.map((i) => i.id));
  const added: string[] = [];
  const updated: string[] = [];
  let removed = 0;
  for (const op of ops) {
    if (op.kind === 'delete') removed++;
    else if (known.has(op.item.id)) updated.push(op.item.name || op.item.id);
    else {
      added.push(op.item.name || op.item.id);
      known.add(op.item.id);
    }
  }
  const parts: string[] = [];
  const list = (names: string[]) =>
    names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
  if (added.length) parts.push(`Add ${list(added)}`);
  if (updated.length) parts.push(`Update ${list([...new Set(updated)])}`);
  if (removed) parts.push(`Remove ${removed} item${removed > 1 ? 's' : ''}`);
  return parts.join('; ') || 'Update wardrobe';
}
