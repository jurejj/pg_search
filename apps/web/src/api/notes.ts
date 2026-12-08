import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  noteListSchema,
  noteSchema,
  type CreateNoteInput,
  type ListNotesQuery,
  type UpdateNoteInput,
} from '@pg-search/shared';
import { api } from './client';
import { queryKeys } from './keys';

export const notesListQuery = (params: ListNotesQuery) =>
  queryOptions({
    queryKey: queryKeys.notes.list(params),
    queryFn: () => api.get('/notes', noteListSchema, params),
    placeholderData: keepPreviousData,
  });

/**
 * After any note change: note lists, the author's detail page, user lists (note counts) and
 * search results (the note search lists notes).
 */
function invalidateAfterNoteChange(qc: QueryClient, userId: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.notes.lists }),
    qc.invalidateQueries({ queryKey: queryKeys.search.all }),
    qc.invalidateQueries({ queryKey: queryKeys.users.detail(userId) }),
    qc.invalidateQueries({ queryKey: queryKeys.users.lists }),
  ]);
}

export function useCreateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNoteInput) => api.post('/notes', noteSchema, input),
    onSuccess: (note) => invalidateAfterNoteChange(qc, note.userId),
  });
}

export function useUpdateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateNoteInput }) =>
      api.patch(`/notes/${id}`, noteSchema, patch),
    onSuccess: (note) => invalidateAfterNoteChange(qc, note.userId),
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; userId: string }) => api.delete(`/notes/${id}`),
    onSuccess: (_data, { userId }) => invalidateAfterNoteChange(qc, userId),
  });
}
