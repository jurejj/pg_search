import type { AnalyzeQuery, ListNotesQuery, PaginationQuery, SearchQuery } from '@pg-search/shared';

/** Every TanStack Query key, so invalidation can target whole groups (e.g. all user lists). */
export const queryKeys = {
  health: ['health'] as const,
  analyze: (params: AnalyzeQuery) => ['analyze', params] as const,
  users: {
    all: ['users'] as const,
    lists: ['users', 'list'] as const,
    list: (params: PaginationQuery) => ['users', 'list', params] as const,
    detail: (id: string) => ['users', 'detail', id] as const,
  },
  notes: {
    all: ['notes'] as const,
    lists: ['notes', 'list'] as const,
    list: (params: ListNotesQuery) => ['notes', 'list', params] as const,
  },
  search: {
    all: ['search'] as const,
    users: (params: SearchQuery) => ['search', 'users', params] as const,
    notes: (params: SearchQuery) => ['search', 'notes', params] as const,
  },
};
