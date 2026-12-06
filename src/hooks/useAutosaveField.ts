import { useEffect, useRef, useState } from 'react';

/**
 * Local text state for a numeric field that autosaves every valid value.
 * While the field has focus it never syncs from the stored value: the echo of
 * an earlier save could otherwise overwrite newer keystrokes. On blur, an
 * invalid draft reverts to the stored value.
 */
export function useAutosaveField(
  stored: number,
  parse: (s: string) => number | null,
  format: (n: number) => string,
  save: (n: number) => void,
) {
  const [text, setText] = useState(() => format(stored));
  const focused = useRef(false);
  const lastSaved = useRef(stored);

  useEffect(() => {
    lastSaved.current = stored;
    if (!focused.current) setText(format(stored));
  }, [stored, format]);

  const parsed = parse(text);

  return {
    value: text,
    invalid: parsed === null,
    onChange: (v: string) => {
      setText(v);
      const n = parse(v);
      if (n !== null && n !== lastSaved.current) {
        lastSaved.current = n;
        save(n);
      }
    },
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      if (parse(text) === null) setText(format(stored));
    },
  };
}
