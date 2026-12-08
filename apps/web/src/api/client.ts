import type { z } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** GET a JSON endpoint under /api and parse the response with a shared Zod schema. */
export async function apiGet<T extends z.ZodType>(
  path: string,
  schema: T,
  params?: Record<string, string | undefined>,
): Promise<z.output<T>> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== '') search.set(key, value);
  }
  const qs = search.toString();
  const res = await fetch(`/api${path}${qs ? `?${qs}` : ''}`);
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message
        : `Request failed with ${res.status}`;
    throw new ApiError(res.status, message, body);
  }
  return schema.parse(body);
}
