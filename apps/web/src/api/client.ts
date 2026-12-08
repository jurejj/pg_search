import { apiErrorSchema, type ApiErrorBody } from '@pg-search/shared';
import type { z } from 'zod';

/** Any failed API call. `status` is 0 when the server couldn't be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: ApiErrorBody,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Per-field messages from a 400 validation error or a 409 conflict. */
  get fieldErrors(): Record<string, string[]> {
    const fields = this.body?.details?.fieldErrors ?? {};
    return Object.fromEntries(
      Object.entries(fields).filter((entry): entry is [string, string[]] => !!entry[1]?.length),
    );
  }

  get formErrors(): string[] {
    return this.body?.details?.formErrors ?? [];
  }
}

type Params = Record<string, string | number | undefined>;

interface RequestOptions<T extends z.ZodType> {
  schema?: T;
  params?: Params;
  body?: unknown;
}

function buildUrl(path: string, params?: Params): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const qs = search.toString();
  return `/api${path}${qs ? `?${qs}` : ''}`;
}

async function request<T extends z.ZodType>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  { schema, params, body }: RequestOptions<T> = {},
): Promise<z.output<T>> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, params), {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server');
  }

  if (res.status === 204) return undefined as z.output<T>;

  const json: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    throw parsed.success
      ? new ApiError(res.status, parsed.data.message, parsed.data)
      : new ApiError(res.status, `Request failed with status ${res.status}`);
  }

  if (!schema) return json as z.output<T>;
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError(res.status, 'Unexpected response from the server');
  return parsed.data;
}

export const api = {
  get: <T extends z.ZodType>(path: string, schema: T, params?: Params) =>
    request('GET', path, { schema, params }),
  post: <T extends z.ZodType>(path: string, schema: T, body: unknown) =>
    request('POST', path, { schema, body }),
  patch: <T extends z.ZodType>(path: string, schema: T, body: unknown) =>
    request('PATCH', path, { schema, body }),
  delete: async (path: string): Promise<void> => {
    await request('DELETE', path);
  },
};
