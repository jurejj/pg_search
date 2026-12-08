import { useEffect, useEffectEvent, useState } from 'react';
import { useDebounced } from '../lib/useDebounced';
import { Input } from './ui';

/**
 * A search box that reports its value (trimmed) once typing pauses for `delayMs`.
 * `value` is the committed search (from the URL); when it changes from outside, such as on Back,
 * the box follows it.
 */
export function SearchInput({
  value,
  onSearch,
  label,
  placeholder,
  delayMs = 300,
}: {
  value: string;
  onSearch: (q: string) => void;
  label: string;
  placeholder?: string;
  delayMs?: number;
}) {
  const [text, setText] = useState(value);
  const debounced = useDebounced(text, delayMs);

  // Follow outside changes, but don't undo what's being typed ("kris " trims to "kris").
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (text.trim() !== value) setText(value);
  }

  // Only a new debounced value searches. Reading `value` and `onSearch` through an effect event
  // means the URL catching up (or a new callback) doesn't search again.
  const search = useEffectEvent((q: string) => {
    if (q !== value) onSearch(q);
  });
  useEffect(() => search(debounced.trim()), [debounced]);

  return (
    <div className="relative">
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="pl-9"
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="currentColor"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
      >
        <path
          fillRule="evenodd"
          d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.45 4.39l3.33 3.33a.75.75 0 1 1-1.06 1.06l-3.33-3.33A7 7 0 0 1 2 9Z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  );
}
