import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import type { UserWithNotes } from '@pg-search/shared';
import { ApiError } from '../../api/client';
import { notesListQuery, useCreateNote } from '../../api/notes';
import { useDeleteUser, useUpdateUser, userQuery } from '../../api/users';
import { ConfirmAction } from '../../components/ConfirmAction';
import { NoteCard } from '../../components/notes/NoteCard';
import { NoteForm } from '../../components/notes/NoteForm';
import { Pagination } from '../../components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '../../components/states';
import { Button, Card, PageHeader } from '../../components/ui';
import { UserForm } from '../../components/users/UserForm';
import { formatDate, formatNumber } from '../../lib/format';
import { pageParams, toPageSearch, validatePageSearch } from '../../lib/search';

export const Route = createFileRoute('/users/$userId')({
  validateSearch: validatePageSearch,
  component: UserPage,
});

const isNotFound = (error: unknown) =>
  error instanceof ApiError && (error.status === 404 || error.status === 400);

function UserPage() {
  const { userId } = Route.useParams();
  const { data: user, error, isPending, refetch } = useQuery(userQuery(userId));

  if (isPending) return <LoadingState label="Loading user…" />;
  if (isNotFound(error)) {
    return (
      <EmptyState title="User not found">
        It may have been deleted.{' '}
        <Link to="/users" className="text-indigo-600 hover:underline">
          Back to users
        </Link>
      </EmptyState>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <div className="space-y-8">
      <UserSummary user={user} />
      <UserNotes userId={user.id} />
    </div>
  );
}

function UserSummary({ user }: { user: UserWithNotes }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const updateUser = useUpdateUser(user.id);
  const deleteUser = useDeleteUser();
  const noteCount = user.notes.length;

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link to="/users" className="text-slate-500 hover:text-slate-900">
          ← Users
        </Link>
      </p>
      {editing ? (
        <Card>
          <h1 className="mb-4 text-lg font-semibold">Edit user</h1>
          <UserForm
            submitLabel="Save changes"
            initialValues={{ name: user.name, email: user.email, bio: user.bio ?? '' }}
            onCancel={() => setEditing(false)}
            onSubmit={async (values) => {
              await updateUser.mutateAsync(values);
              setEditing(false);
            }}
          />
        </Card>
      ) : (
        <>
          <PageHeader
            title={user.name}
            description={
              <>
                {user.email} · joined {formatDate(user.createdAt)}
              </>
            }
            actions={
              <>
                <Button onClick={() => setEditing(true)}>Edit</Button>
                <ConfirmAction
                  label="Delete"
                  prompt={
                    noteCount > 0
                      ? `Delete ${user.name} and their ${formatNumber(noteCount)} notes?`
                      : `Delete ${user.name}?`
                  }
                  confirmLabel="Delete user"
                  isPending={deleteUser.isPending}
                  onConfirm={() =>
                    deleteUser.mutate(user.id, {
                      onSuccess: () => void navigate({ to: '/users' }),
                    })
                  }
                />
              </>
            }
          />
          {deleteUser.error && (
            <p role="alert" className="-mt-3 mb-4 text-sm text-rose-600">
              Could not delete: {deleteUser.error.message}
            </p>
          )}
          <Card>
            <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Bio</h2>
            <p className="mt-2 text-sm whitespace-pre-line text-slate-700">
              {user.bio ?? <span className="text-slate-400">No bio yet.</span>}
            </p>
          </Card>
        </>
      )}
    </div>
  );
}

function UserNotes({ userId }: { userId: string }) {
  const { page, size, limit, offset } = pageParams(Route.useSearch());
  const navigate = useNavigate({ from: Route.fullPath });
  const [adding, setAdding] = useState(false);
  const createNote = useCreateNote();
  const { data, error, isPending, isFetching, refetch } = useQuery(
    notesListQuery({ userId, limit, offset }),
  );

  const goTo = (nextPage: number, nextSize: number) =>
    void navigate({ search: toPageSearch(nextPage, nextSize), resetScroll: false });

  return (
    <section aria-labelledby="notes-heading">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="notes-heading" className="text-lg font-semibold">
          Notes {data && <span className="text-slate-400">({formatNumber(data.total)})</span>}
        </h2>
        {!adding && (
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add note
          </Button>
        )}
      </div>

      {adding && (
        <Card className="mb-4">
          <h3 className="mb-4 font-medium">New note</h3>
          <NoteForm
            submitLabel="Add note"
            onCancel={() => setAdding(false)}
            onSubmit={async (values) => {
              await createNote.mutateAsync({ userId, ...values });
              setAdding(false);
              goTo(1, size); // newest first, so the new note is on page 1
            }}
          />
        </Card>
      )}

      {isPending ? (
        <LoadingState label="Loading notes…" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.total === 0 ? (
        <EmptyState title="No notes yet">Add the first one above.</EmptyState>
      ) : data.items.length === 0 ? (
        <EmptyState title="Nothing on this page">
          <button className="text-indigo-600 hover:underline" onClick={() => goTo(1, size)}>
            Go to the first page
          </button>
        </EmptyState>
      ) : (
        <>
          <div className="space-y-3">
            {data.items.map((note) => (
              <NoteCard key={note.id} note={note} />
            ))}
          </div>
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
    </section>
  );
}
