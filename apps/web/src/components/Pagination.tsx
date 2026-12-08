import { useId } from 'react';
import { formatNumber } from '../lib/format';
import { PAGE_SIZES } from '../lib/search';
import { Button } from './ui';

/** "Showing 21–40 of 29,925", a page-size picker and first/previous/next/last. Pages are 1-based. */
export function Pagination({
  page,
  pageSize,
  total,
  onChange,
  isFetching = false,
  noun = 'items',
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number, pageSize: number) => void;
  isFetching?: boolean;
  noun?: string;
}) {
  const sizeId = useId();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : Math.min((page - 1) * pageSize + 1, total);
  const to = Math.min(page * pageSize, total);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm text-slate-600"
    >
      <div className="flex items-center gap-4">
        <p aria-live="polite">
          Showing <span className="font-medium text-slate-900">{formatNumber(from)}</span>–
          <span className="font-medium text-slate-900">{formatNumber(to)}</span> of{' '}
          <span className="font-medium text-slate-900">{formatNumber(total)}</span> {noun}
          {isFetching && <span className="ml-2 text-slate-400">Loading…</span>}
        </p>
        <label htmlFor={sizeId} className="flex items-center gap-2">
          Per page
          <select
            id={sizeId}
            value={pageSize}
            onChange={(e) => onChange(1, Number(e.target.value))}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-2">
        <Button onClick={() => onChange(1, pageSize)} disabled={page <= 1} aria-label="First page">
          «
        </Button>
        <Button onClick={() => onChange(page - 1, pageSize)} disabled={page <= 1}>
          Previous
        </Button>
        <span className="px-1 tabular-nums">
          Page {formatNumber(page)} of {formatNumber(pageCount)}
        </span>
        <Button onClick={() => onChange(page + 1, pageSize)} disabled={page >= pageCount}>
          Next
        </Button>
        <Button
          onClick={() => onChange(pageCount, pageSize)}
          disabled={page >= pageCount}
          aria-label="Last page"
        >
          »
        </Button>
      </div>
    </nav>
  );
}
