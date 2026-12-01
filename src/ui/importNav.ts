import { parseImport } from '../lib/importText';
import { app } from '../state/app';
import { go } from './hooks';

/** Create drafts from pasted "Paste from Claude" text and open them. Throws a friendly error. */
export function importText(text: string) {
  const ids = app.importDrafts(parseImport(text));
  go(ids.length === 1 ? `/scan/${ids[0]}` : '/scan', true);
}
