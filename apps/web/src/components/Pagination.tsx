import { formatNumber } from '../lib/format';
import { Button } from './ui';

/** "Showing 21–40 of 29,925" with previous/next buttons. Pages are 1-based. */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  isFetching = false,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  isFetching?: boolean;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm text-slate-600"
    >
      <p aria-live="polite">
        Showing <span className="font-medium text-slate-900">{formatNumber(from)}</span>–
        <span className="font-medium text-slate-900">{formatNumber(to)}</span> of{' '}
        <span className="font-medium text-slate-900">{formatNumber(total)}</span>
        {isFetching && <span className="ml-2 text-slate-400">Loading…</span>}
      </p>
      <div className="flex items-center gap-2">
        <Button onClick={() => onPageChange(1)} disabled={page <= 1} aria-label="First page">
          «
        </Button>
        <Button onClick={() => onPageChange(page - 1)} disabled={page <= 1}>
          Previous
        </Button>
        <span className="px-1 tabular-nums">
          Page {formatNumber(page)} of {formatNumber(pageCount)}
        </span>
        <Button onClick={() => onPageChange(page + 1)} disabled={page >= pageCount}>
          Next
        </Button>
        <Button
          onClick={() => onPageChange(pageCount)}
          disabled={page >= pageCount}
          aria-label="Last page"
        >
          »
        </Button>
      </div>
    </nav>
  );
}
