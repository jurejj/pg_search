import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { createColumnHelper, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useState } from 'react';
import type { UserHit, UserListItem } from '@pg-search/shared';
import { userSearchQuery } from '../../api/search';
import { useCreateUser, usersListQuery } from '../../api/users';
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
import { Button, Card, PageHeader } from '../../components/ui';
import { UserForm } from '../../components/users/UserForm';
import { formatDate, formatNumber } from '../../lib/format';
import { pageParams, toPageSearch, validateQuerySearch, type QuerySearch } from '../../lib/search';

/** `?q=` is the name search; empty means the plain list. */
export const Route = createFileRoute('/users/')({
  validateSearch: validateQuerySearch,
  component: UsersPage,
});

const nameLink = (user: { id: string; name: string }) => (
  <Link
    to="/users/$userId"
    params={{ userId: user.id }}
    className="font-medium text-indigo-600 hover:underline"
  >
    {user.name}
  </Link>
);

const column = createColumnHelper<UserListItem>();
const columns = [
  column.accessor('name', { header: 'Name', cell: (info) => nameLink(info.row.original) }),
  column.accessor('email', { header: 'Email' }),
  column.accessor('noteCount', {
    header: 'Notes',
    cell: (info) => formatNumber(info.getValue()),
    meta: { className: 'text-right tabular-nums' },
  }),
  column.accessor('createdAt', {
    header: 'Joined',
    cell: (info) => formatDate(info.getValue()),
    meta: { className: 'whitespace-nowrap' },
  }),
];

const hitColumn = createColumnHelper<UserHit>();
const hitColumns = [
  hitColumn.accessor('name', { header: 'Name', cell: (info) => nameLink(info.row.original) }),
  hitColumn.accessor('email', { header: 'Email' }),
  hitColumn.accessor('match', {
    header: 'Match',
    cell: (info) => <MatchBadge match={info.getValue()} />,
  }),
  hitColumn.accessor('rank', {
    header: 'Rank',
    cell: (info) => rankText(info.row.original),
    meta: { className: 'text-right tabular-nums' },
  }),
  hitColumn.accessor('similarity', {
    header: 'Similarity',
    cell: (info) => similarityText(info.row.original),
    meta: { className: 'text-right tabular-nums' },
  }),
];

function UsersPage() {
  const search = Route.useSearch();
  const q = search.q ?? '';
  const navigate = useNavigate({ from: Route.fullPath });
  const [creating, setCreating] = useState(false);
  const createUser = useCreateUser();

  return (
    <div>
      <PageHeader
        title="Users"
        actions={
          !creating && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              New user
            </Button>
          )
        }
      />

      {creating && (
        <Card className="mb-6">
          <h2 className="mb-4 font-medium">New user</h2>
          <UserForm
            submitLabel="Create user"
            onCancel={() => setCreating(false)}
            onSubmit={async (values) => {
              const user = await createUser.mutateAsync(values);
              await navigate({ to: '/users/$userId', params: { userId: user.id } });
            }}
          />
        </Card>
      )}

      <div className="mb-4">
        <SearchInput
          label="Search users by name"
          placeholder="Search by name: kri, ada lov, kris -smi, ada or grace"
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

      {q ? <UserSearchResults q={q} search={search} /> : <UserList search={search} />}
    </div>
  );
}

/** All users, newest first. */
function UserList({ search }: { search: QuerySearch }) {
  const { page, size, limit, offset } = pageParams(search);
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useQuery(
    usersListQuery({ limit, offset }),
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
      {isPending ? (
        <LoadingState label="Loading users…" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.total === 0 ? (
        <EmptyState title="No users yet">
          Create one above, or load sample data with{' '}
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
            noun="users"
            isFetching={isFetching}
            onChange={goTo}
          />
        </>
      )}
    </div>
  );
}

/** Users whose name matches `q`, best match first (GET /api/search). */
function UserSearchResults({ q, search }: { q: string; search: QuerySearch }) {
  const { page, size, limit, offset } = pageParams(search);
  const navigate = useNavigate({ from: Route.fullPath });
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useQuery(
    userSearchQuery({ q, limit, offset }),
  );

  const table = useReactTable({
    data: data?.users ?? [],
    columns: hitColumns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualPagination: true,
    rowCount: data?.total.users ?? 0,
  });

  const goTo = (nextPage: number, nextSize: number) =>
    void navigate({ search: (prev) => ({ ...prev, ...toPageSearch(nextPage, nextSize) }) });

  if (isPending) return <LoadingState label="Searching…" />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;

  return (
    <div>
      <SearchSummary query={data.query} tookMs={data.debug.tookMs} target="names" />
      {data.hint ? (
        <EmptyState title={data.hint} />
      ) : data.total.users === 0 ? (
        <EmptyState title={`No users match “${data.query.q}”`}>
          Search looks at names only. It matches the beginning of each word, or names similar enough
          to what you typed to be a typo.
        </EmptyState>
      ) : data.users.length === 0 ? (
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
            total={data.total.users}
            noun="matches"
            isFetching={isFetching}
            onChange={goTo}
          />
        </>
      )}
    </div>
  );
}
