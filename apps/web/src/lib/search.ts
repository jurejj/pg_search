export const PAGE_SIZES = [10, 20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;

/** `?page=&size=` search params. Defaults are left out of the URL to keep links clean. */
export interface PageSearch {
  page?: number;
  size?: number;
}

export function validatePageSearch(search: Record<string, unknown>): PageSearch {
  const page = Number(search.page);
  const size = Number(search.size);
  return {
    page: Number.isInteger(page) && page > 1 ? page : undefined,
    size:
      (PAGE_SIZES as readonly number[]).includes(size) && size !== DEFAULT_PAGE_SIZE
        ? size
        : undefined,
  };
}

/** Resolves defaults and turns page/size into the API's limit/offset. */
export function pageParams({ page = 1, size = DEFAULT_PAGE_SIZE }: PageSearch) {
  return { page, size, limit: size, offset: (page - 1) * size };
}

/** Search params for a page change; page 1 and the default size are omitted. */
export const toPageSearch = (page: number, size: number): PageSearch => ({
  page: page > 1 ? page : undefined,
  size: size !== DEFAULT_PAGE_SIZE ? size : undefined,
});

/** Page params plus `?q=`, for pages with a search box. An empty `q` means the plain list. */
export interface QuerySearch extends PageSearch {
  q?: string;
}

/** Max length of `q`, as the API's searchQuerySchema allows. */
const MAX_QUERY_LENGTH = 500;

export function validateQuerySearch(search: Record<string, unknown>): QuerySearch {
  const q = typeof search.q === 'string' ? search.q.trim().slice(0, MAX_QUERY_LENGTH) : '';
  return { ...validatePageSearch(search), q: q || undefined };
}
