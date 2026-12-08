import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  userListSchema,
  userSchema,
  userWithNotesSchema,
  type CreateUserInput,
  type PaginationQuery,
  type UpdateUserInput,
} from '@pg-search/shared';
import { api } from './client';
import { queryKeys } from './keys';

export const usersListQuery = (params: PaginationQuery) =>
  queryOptions({
    queryKey: queryKeys.users.list(params),
    queryFn: () => api.get('/users', userListSchema, params),
    placeholderData: keepPreviousData,
  });

export const userQuery = (id: string) =>
  queryOptions({
    queryKey: queryKeys.users.detail(id),
    queryFn: () => api.get(`/users/${id}`, userWithNotesSchema),
  });

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => api.post('/users', userSchema, input),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.users.lists }),
        qc.invalidateQueries({ queryKey: queryKeys.search.all }),
      ]),
  });
}

export function useUpdateUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdateUserInput) => api.patch(`/users/${id}`, userSchema, patch),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.users.all }),
        qc.invalidateQueries({ queryKey: queryKeys.search.all }),
        // Note lists show the author's name.
        qc.invalidateQueries({ queryKey: queryKeys.notes.lists }),
      ]),
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/users/${id}`),
    onSuccess: (_data, id) => {
      qc.removeQueries({ queryKey: queryKeys.users.detail(id) });
      return Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.users.lists }),
        qc.invalidateQueries({ queryKey: queryKeys.search.all }),
        // Their notes are gone too (ON DELETE CASCADE).
        qc.invalidateQueries({ queryKey: queryKeys.notes.all }),
      ]);
    },
  });
}
