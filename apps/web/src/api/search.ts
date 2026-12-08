import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import {
  noteSearchResponseSchema,
  userSearchResponseSchema,
  type SearchQuery,
} from '@pg-search/shared';
import { api } from './client';
import { queryKeys } from './keys';

/** GET /api/search: users whose name matches. */
export const userSearchQuery = (params: SearchQuery) =>
  queryOptions({
    queryKey: queryKeys.search.users(params),
    queryFn: () => api.get('/search', userSearchResponseSchema, params),
    // Keep the previous results on screen while the next keystroke's results load.
    placeholderData: keepPreviousData,
  });

/** GET /api/search/notes: notes whose author's name matches. */
export const noteSearchQuery = (params: SearchQuery) =>
  queryOptions({
    queryKey: queryKeys.search.notes(params),
    queryFn: () => api.get('/search/notes', noteSearchResponseSchema, params),
    placeholderData: keepPreviousData,
  });
