import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { healthResponseSchema } from '@pg-search/shared';
import { createTestApp, resetDatabase } from './app';
import { TEST_DATABASE } from './test-db';

describe('GET /api/health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  beforeEach(() => resetDatabase(app));
  afterAll(() => app.close());

  it('reports the database connection', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    const body = healthResponseSchema.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.db.connected).toBe(true);
    expect(body.db.database).toBe(TEST_DATABASE);
    expect(body.db.version).toMatch(/^18\./);
    expect(Number.isNaN(Date.parse(body.db.serverTime))).toBe(false);
  });

  it('returns 404 in the standard error shape for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/nope').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, message: expect.any(String) });
  });
});

describe('GET /api/analyze (validation errors)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('returns 400 with field errors for invalid input', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/analyze')
      .query({ text: '', config: 'klingon' })
      .expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, message: 'Validation failed' });
    expect(Object.keys(res.body.details.fieldErrors).sort()).toEqual(['config', 'text']);
  });

  it('stems text and query with the english config', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/analyze')
      .query({ text: 'running foxes', q: 'run fox' })
      .expect(200);
    expect(res.body).toMatchObject({ tsvector: "'fox':2 'run':1", matches: true });
  });
});
