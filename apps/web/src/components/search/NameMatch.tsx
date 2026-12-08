import type { UserSearchResponse } from '@pg-search/shared';
import { formatNumber, formatRank } from '../../lib/format';
import { Tag } from '../ui';

interface NameMatch {
  match: 'fulltext' | 'fuzzy';
  rank: number;
  similarity: number | null;
}

/** How a name matched: full text (word or prefix), or fuzzy (trigram similarity, pg_trgm). */
export function MatchBadge({ match }: { match: NameMatch['match'] }) {
  return match === 'fulltext' ? (
    <Tag>full text</Tag>
  ) : (
    <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
      fuzzy
    </span>
  );
}

/** ts_rank, which only means something for full-text matches. */
export const rankText = ({ match, rank }: NameMatch): string =>
  match === 'fulltext' ? formatRank(rank) : '–';

export const similarityText = ({ similarity }: NameMatch): string =>
  similarity === null ? '–' : similarity.toFixed(2);

/**
 * "Postgres searched names for 'jur':* or names similar to jur (similarity ≥ 0.3) in 4 ms".
 * `target` says whose names: the users', or the notes' authors'.
 */
export function SearchSummary({
  query,
  tookMs,
  target,
}: {
  query: UserSearchResponse['query'];
  tookMs: number;
  target: string;
}) {
  if (!query.tsquery) return null;
  return (
    <p className="mb-3 text-sm text-slate-500">
      Postgres searched {target} for{' '}
      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">{query.tsquery}</code>
      {query.fuzzy && (
        <>
          {' '}
          or names similar to{' '}
          <code className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
            {query.fuzzy.text}
          </code>{' '}
          (similarity ≥ {query.fuzzy.threshold})
        </>
      )}{' '}
      in {formatNumber(tookMs)} ms
    </p>
  );
}
