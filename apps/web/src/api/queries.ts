import { queryOptions, keepPreviousData } from '@tanstack/react-query';
import { analyzeResponseSchema, healthResponseSchema, type AnalyzeQuery } from '@pg-search/shared';
import { apiGet } from './client';

export const queryKeys = {
  health: ['health'] as const,
  analyze: (params: AnalyzeQuery) => ['analyze', params] as const,
};

export const healthQuery = queryOptions({
  queryKey: queryKeys.health,
  queryFn: () => apiGet('/health', healthResponseSchema),
});

export const analyzeQuery = (params: AnalyzeQuery) =>
  queryOptions({
    queryKey: queryKeys.analyze(params),
    queryFn: () =>
      apiGet('/analyze', analyzeResponseSchema, {
        text: params.text,
        q: params.q,
        config: params.config,
      }),
    enabled: params.text.trim().length > 0,
    placeholderData: keepPreviousData,
  });
