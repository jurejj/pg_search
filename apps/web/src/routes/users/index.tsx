import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { createColumnHelper, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useState } from 'react';
import type { UserListItem } from '@pg-search/shared';
import { useCreateUser, usersListQuery } from '../../api/users';
import { DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/states';
import { Button, Card, PageHeader } from '../../components/ui';
import { UserForm } from '../../components/users/UserForm';
import { formatDate, formatNumber } from '../../lib/format';
import { pageParams, toPageSearch, validatePageSearch } from '../../lib/search';

export const Route = createFileRoute('/users/')({
  validateSearch: validatePageSearch,
  component: UsersPage,
});

const column = createColumnHelper<UserListItem>();
const columns = [
  column.accessor('name', {
    header: 'Name',
    cell: (info) => (
      <Link
        to="/users/$userId"
        params={{ userId: info.row.original.id }}
        className="font-medium text-indigo-600 hover:underline"
      >
        {info.getValue()}
      </Link>
    ),
  }),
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

function UsersPage() {
  const { page, size, limit, offset } = pageParams(Route.useSearch());
  const navigate = useNavigate({ from: Route.fullPath });
  const [creating, setCreating] = useState(false);
  const createUser = useCreateUser();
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
      <PageHeader
        title="Users"
        description={data ? `${formatNumber(data.total)} users` : undefined}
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
