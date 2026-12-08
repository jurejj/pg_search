import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { createColumnHelper, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { NoteListItem } from '@pg-search/shared';
import { notesListQuery } from '../../api/notes';
import { DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/states';
import { PageHeader, Tag } from '../../components/ui';
import { formatDate, formatNumber } from '../../lib/format';
import { pageParams, toPageSearch, validatePageSearch } from '../../lib/search';

export const Route = createFileRoute('/notes/')({
  validateSearch: validatePageSearch,
  component: NotesPage,
});

const PREVIEW_LENGTH = 140;
const preview = (body: string) =>
  body.length > PREVIEW_LENGTH ? `${body.slice(0, PREVIEW_LENGTH).trimEnd()}…` : body;

const column = createColumnHelper<NoteListItem>();
const columns = [
  column.accessor('title', {
    header: 'Note',
    cell: (info) => (
      <div className="max-w-xl">
        <p className="font-medium text-slate-900">{info.getValue()}</p>
        <p className="mt-0.5 text-xs text-slate-500">{preview(info.row.original.body)}</p>
      </div>
    ),
  }),
  column.accessor((note) => note.user.name, {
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
  column.accessor('tags', {
    header: 'Tags',
    cell: (info) => (
      <div className="flex flex-wrap gap-1">
        {info.getValue().map((tag) => (
          <Tag key={tag}>{tag}</Tag>
        ))}
      </div>
    ),
  }),
  column.accessor('createdAt', {
    header: 'Created',
    cell: (info) => formatDate(info.getValue()),
    meta: { className: 'whitespace-nowrap' },
  }),
];

function NotesPage() {
  const { page, size, limit, offset } = pageParams(Route.useSearch());
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useQuery(
    notesListQuery({ limit, offset }),
  );

  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualPagination: true,
    rowCount: data?.total ?? 0,
  });

  const goTo = (nextPage: number, nextSize: number) =>
    void navigate({ search: toPageSearch(nextPage, nextSize) });

  return (
    <div>
      <PageHeader
        title="Notes"
        description={
          data
            ? `${formatNumber(data.total)} notes, newest first. Add notes from a user's page.`
            : undefined
        }
      />
      {isPending ? (
        <LoadingState label="Loading notes…" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.total === 0 ? (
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
      )}
    </div>
  );
}
