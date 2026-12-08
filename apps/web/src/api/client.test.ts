import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { api, ApiError } from './client';

function respond(status: number, body?: unknown) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const itemSchema = z.object({ id: z.string() });

describe('api client', () => {
  it('parses a successful response and skips empty query params', async () => {
    const fetchMock = respond(200, { id: 'a' });
    await expect(
      api.get('/things', itemSchema, { limit: 5, q: '', userId: undefined }),
    ).resolves.toEqual({ id: 'a' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/things?limit=5',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('sends JSON bodies on POST and PATCH', async () => {
    const fetchMock = respond(201, { id: 'b' });
    await api.post('/things', itemSchema, { name: 'x' });
    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"name":"x"}');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
  });

  it('resolves to undefined on 204 No Content', async () => {
    respond(204);
    await expect(api.delete('/things/1')).resolves.toBeUndefined();
  });

  it('throws an ApiError with the server message and field errors', async () => {
    respond(409, {
      statusCode: 409,
      message: 'Email is already in use',
      details: { fieldErrors: { email: ['Email is already in use'] } },
    });
    const error = await api.post('/users', itemSchema, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: 'Email is already in use' });
    expect((error as ApiError).fieldErrors).toEqual({ email: ['Email is already in use'] });
  });

  it('exposes form-level errors from a 400', async () => {
    respond(400, {
      statusCode: 400,
      message: 'Validation failed',
      details: { formErrors: ['Nothing to update'], fieldErrors: {} },
    });
    const error = (await api
      .patch('/users/1', itemSchema, {})
      .catch((e: unknown) => e)) as ApiError;
    expect(error.formErrors).toEqual(['Nothing to update']);
    expect(error.fieldErrors).toEqual({});
  });

  it('falls back to a generic message when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 })),
    );
    await expect(api.get('/things', itemSchema)).rejects.toMatchObject({
      status: 502,
      message: 'Request failed with status 502',
    });
  });

  it('reports a network failure as status 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')),
    );
    await expect(api.get('/things', itemSchema)).rejects.toMatchObject({
      status: 0,
      message: 'Could not reach the server',
    });
  });

  it('rejects a response that does not match the schema', async () => {
    respond(200, { id: 42 });
    await expect(api.get('/things', itemSchema)).rejects.toMatchObject({
      message: 'Unexpected response from the server',
    });
  });
});
