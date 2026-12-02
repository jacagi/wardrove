import { useCallback, useEffect, useRef, useState } from 'react';

/** A short "… · Undo" bar instead of confirm dialogs. */
export function useUndo(ms = 6000) {
  const [state, setState] = useState<{ text: string; undo: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const notify = useCallback(
    (text: string, undo: () => void) => {
      setState({ text, undo });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setState(null), ms);
    },
    [ms],
  );

  const bar = state ? (
    <div className="snackbar" role="status">
      <span>{state.text}</span>
      <button
        className="link"
        onClick={() => {
          state.undo();
          setState(null);
          clearTimeout(timer.current);
        }}
      >
        Undo
      </button>
    </div>
  ) : null;

  return { notify, bar };
}
