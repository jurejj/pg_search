import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { searchResponseSchema, type SearchQuery } from '@pg-search/shared';
import { api } from './client';
import { queryKeys } from './keys';

/** GET /api/search: full-text search (users by name, for now). */
export const searchQuery = (params: SearchQuery) =>
  queryOptions({
    queryKey: queryKeys.search.results(params),
    queryFn: () => api.get('/search', searchResponseSchema, params),
    // Keep the previous results on screen while the next keystroke's results load.
    placeholderData: keepPreviousData,
  });
