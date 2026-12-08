import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { analyzeResponseSchema, healthResponseSchema, type AnalyzeQuery } from '@pg-search/shared';
import { api } from './client';
import { queryKeys } from './keys';

export const healthQuery = queryOptions({
  queryKey: queryKeys.health,
  queryFn: () => api.get('/health', healthResponseSchema),
});

export const analyzeQuery = (params: AnalyzeQuery) =>
  queryOptions({
    queryKey: queryKeys.analyze(params),
    queryFn: () => api.get('/analyze', analyzeResponseSchema, params),
    enabled: params.text.trim().length > 0,
    placeholderData: keepPreviousData,
  });
