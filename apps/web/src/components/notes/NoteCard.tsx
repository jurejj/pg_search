import { useState } from 'react';
import type { Note } from '@pg-search/shared';
import { useDeleteNote, useUpdateNote } from '../../api/notes';
import { formatDateTime } from '../../lib/format';
import { ConfirmAction } from '../ConfirmAction';
import { Button, Card, Tag } from '../ui';
import { NoteForm } from './NoteForm';

export function NoteCard({ note }: { note: Note }) {
  const [editing, setEditing] = useState(false);
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();
  const edited = note.updatedAt !== note.createdAt;

  if (editing) {
    return (
      <Card>
        <h3 className="mb-4 font-medium">Edit note</h3>
        <NoteForm
          submitLabel="Save note"
          initialValues={{ title: note.title, body: note.body, tags: note.tags.join(', ') }}
          onCancel={() => setEditing(false)}
          onSubmit={async (patch) => {
            await updateNote.mutateAsync({ id: note.id, patch });
            setEditing(false);
          }}
        />
      </Card>
    );
  }

  return (
    <Card>
      <article>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-medium text-slate-900">{note.title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
              {edited && (
                <>
                  {' · edited '}
                  <time dateTime={note.updatedAt}>{formatDateTime(note.updatedAt)}</time>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <ConfirmAction
              label="Delete"
              prompt="Delete this note?"
              confirmLabel="Delete note"
              isPending={deleteNote.isPending}
              onConfirm={() => deleteNote.mutate({ id: note.id, userId: note.userId })}
            />
          </div>
        </header>
        <p className="mt-3 text-sm whitespace-pre-line text-slate-700">{note.body}</p>
        {note.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {note.tags.map((tag) => (
              <Tag key={tag}>{tag}</Tag>
            ))}
          </div>
        )}
        {deleteNote.error && (
          <p role="alert" className="mt-2 text-sm text-rose-600">
            Could not delete: {deleteNote.error.message}
          </p>
        )}
      </article>
    </Card>
  );
}
