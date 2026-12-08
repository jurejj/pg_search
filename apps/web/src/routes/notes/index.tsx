import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { createColumnHelper, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { NoteHit, NoteListItem } from '@pg-search/shared';
import { notesListQuery } from '../../api/notes';
import { noteSearchQuery } from '../../api/search';
import { DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { SearchInput } from '../../components/SearchInput';
import {
  MatchBadge,
  rankText,
  SearchSummary,
  similarityText,
} from '../../components/search/NameMatch';
import { EmptyState, ErrorState, LoadingState } from '../../components/states';
import { PageHeader, Tag } from '../../components/ui';
import { formatDate, formatNumber } from '../../lib/format';
import { pageParams, toPageSearch, validateQuerySearch, type QuerySearch } from '../../lib/search';

/** `?q=` searches notes by their author's name; empty means the plain list. */
export const Route = createFileRoute('/notes/')({
  validateSearch: validateQuerySearch,
  component: NotesPage,
});

const PREVIEW_LENGTH = 140;
const preview = (body: string) =>
  body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH).trimEnd()}…` : body;

/** Note, author, tags and created date: the same for the list and for search results. */
function noteColumns<T extends NoteListItem>() {
  const column = createColumnHelper<T>();
  return {
    note: column.accessor((note) => note.title, {
      id: 'title',
      header: 'Note',
      cell: (info) => (
        <div className="max-w-xl">
          <p className="font-medium text-slate-900">{info.getValue()}</p>
          <p className="mt-0.5 text-xs text-slate-500">{preview(info.row.original.body)}</p>
        </div>
      ),
    }),
    author: column.accessor((note) => note.user.name, {
      id: 'author',
      header: 'Author',
      cell: (info) => (
        <Link
          to="/users/$userId"
          params={{ userId: info.row.original.user.id }}
          className="whitespace-nowrap text-indigo-600 hover:underline"
        >
          {info.getValue()}
        </Link>
      ),
    }),
    tags: column.accessor((note) => note.tags, {
      id: 'tags',
      header: 'Tags',
      cell: (info) => (
        <div className="flex flex-wrap gap-1">
          {info.getValue().map((tag) => (
            <Tag key={tag}>{tag}</Tag>
          ))}
        </div>
      ),
    }),
    created: column.accessor((note) => note.createdAt, {
      id: 'createdAt',
      header: 'Created',
      cell: (info) => formatDate(info.getValue()),
      meta: { className: 'whitespace-nowrap' },
    }),
  };
}

const listColumns = (() => {
  const c = noteColumns<NoteListItem>();
  return [c.note, c.author, c.tags, c.created];
})();

const hitColumns = (() => {
  const c = noteColumns<NoteHit>();
  const column = createColumnHelper<NoteHit>();
  return [
    c.note,
    c.author,
    // How the author's name matched; all notes of one author share it.
    column.accessor('match', {
      header: 'Author match',
      cell: (info) => (
        <div className="whitespace-nowrap">
          <MatchBadge match={info.getValue()} />
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            rank {rankText(info.row.original)} · similarity {similarityText(info.row.original)}
          </p>
        </div>
      ),
    }),
    c.tags,
    c.created,
  ];
})();

function NotesPage() {
  const search = Route.useSearch();
  const q = search.q ?? '';
  const navigate = useNavigate({ from: Route.fullPath });

  return (
    <div>
      <PageHeader title="Notes" description="Add notes from a user's page." />

      <div className="mb-4">
        <SearchInput
          label="Search notes by author name"
          placeholder="Search by author name: kri, ada lov, kris -smi, ada or grace"
          value={q}
          // A new search starts on page 1; replace, so each keystroke isn't a history entry.
          onSearch={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, q: next || undefined, page: undefined }),
              replace: true,
            })
          }
        />
      </div>

      {q ? <NoteSearchResults q={q} search={search} /> : <NoteList search={search} />}
    </div>
  );
}

/** All notes, newest first. */
function NoteList({ search }: { search: QuerySearch }) {
  const { page, size, limit, offset } = pageParams(search);
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useQuery(
    notesListQuery({ limit, offset }),
  );

  const table = useReactTable({
    data: data?.items ?? [],
    columns: listColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualPagination: true,
    rowCount: data?.total ?? 0,
  });

  const goTo = (nextPage: number, nextSize: number) =>
    void navigate({ search: toPageSearch(nextPage, nextSize) });

  if (isPending) return <LoadingState label="Loading notes…" />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;

  return data.total === 0 ? (
    <EmptyState title="No notes yet">
      Add notes from a user&apos;s page, or load sample data with{' '}
      <code className="text-slate-700">pnpm db:seed</code>.
    </EmptyState>
  ) : data.items.length === 0 ? (
    <EmptyState title="Nothing on this page">
      <button className="text-indigo-600 hover:underline" onClick={() => goTo(1, size)}>
        Go to the first page
      </button>
    </EmptyState>
  ) : (
    <>
      <p className="mb-3 text-sm text-slate-500">{formatNumber(data.total)} notes, newest first.</p>
      <DataTable table={table} dimmed={isPlaceholderData} />
      <Pagination
        page={page}
        pageSize={size}
        total={data.total}
        noun="notes"
        isFetching={isFetching}
        onChange={goTo}
      />
    </>
  );
}

/**
 * Notes whose author's name matches `q` (GET /api/search/notes): best-matching author first,
 * newest note first within an author.
 */
function NoteSearchResults({ q, search }: { q: string; search: QuerySearch }) {
  const { page, size, limit, offset } = pageParams(search);
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useQuery(
    noteSearchQuery({ q, limit, offset }),
  );

  const table = useReactTable({
    data: data?.notes ?? [],
    columns: hitColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualPagination: true,
    rowCount: data?.total.notes ?? 0,
  });

  const goTo = (nextPage: number, nextSize: number) =>
    void navigate({ search: (prev) => ({ ...prev, ...toPageSearch(nextPage, nextSize) }) });

  if (isPending) return <LoadingState label="Searching…" />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;

  return (
    <div>
      <SearchSummary query={data.query} tookMs={data.debug.tookMs} target="authors' names" />
      {data.hint ? (
        <EmptyState title={data.hint} />
      ) : data.total.notes === 0 ? (
        <EmptyState title={`No notes by an author matching “${data.query.q}”`}>
          Search looks at authors&apos; names only. It matches the beginning of each word, or names
          similar enough to what you typed to be a typo.
        </EmptyState>
      ) : data.notes.length === 0 ? (
        <EmptyState title="Nothing on this page">
          <button className="text-indigo-600 hover:underline" onClick={() => goTo(1, size)}>
            Go to the first page
          </button>
        </EmptyState>
      ) : (
        <>
          <DataTable table={table} dimmed={isPlaceholderData} />
          <Pagination
            page={page}
            pageSize={size}
            total={data.total.notes}
            noun="notes"
            isFetching={isFetching}
            onChange={goTo}
          />
        </>
      )}
    </div>
  );
}
