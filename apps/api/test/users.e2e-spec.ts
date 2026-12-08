import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { userListSchema, userSchema, userWithNotesSchema } from '@pg-search/shared';
import { createTestApp, resetDatabase } from './app';
import { fixtures } from './fixtures';

const MISSING_ID = '01900000-0000-7000-8000-000000000000';

describe('Users API', () => {
  let app: INestApplication;
  let fx: ReturnType<typeof fixtures>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    fx = fixtures(app);
  });
  beforeEach(() => resetDatabase(app));
  afterAll(() => app.close());

  describe('POST /api/users', () => {
    it('creates a user, normalizing input', async () => {
      const res = await http()
        .post('/api/users')
        .send({ name: '  Ada Lovelace ', email: ' Ada@Example.com ', bio: '' })
        .expect(201);
      const user = userSchema.parse(res.body);
      expect(user).toMatchObject({ name: 'Ada Lovelace', email: 'ada@example.com', bio: null });
    });

    it('rejects invalid input with field errors', async () => {
      const res = await http().post('/api/users').send({ name: '', email: 'nope' }).expect(400);
      expect(Object.keys(res.body.details.fieldErrors).sort()).toEqual(['email', 'name']);
    });

    it('returns 409 with an email field error for a duplicate email, ignoring case', async () => {
      await fx.user({ email: 'taken@example.com' });
      const res = await http()
        .post('/api/users')
        .send({ name: 'Someone', email: 'TAKEN@example.com' })
        .expect(409);
      expect(res.body).toMatchObject({
        statusCode: 409,
        message: 'Email is already in use',
        details: { fieldErrors: { email: ['Email is already in use'] } },
      });
    });
  });

  describe('GET /api/users', () => {
    it('lists users newest first, with note counts and pagination', async () => {
      const first = await fx.user({ name: 'First' });
      await fx.user({ name: 'Second' });
      const third = await fx.user({ name: 'Third' });
      await fx.note(first.id);
      await fx.note(first.id);
      await fx.note(third.id);

      const res = await http().get('/api/users').query({ limit: 2, offset: 0 }).expect(200);
      const page = userListSchema.parse(res.body);
      expect(page.total).toBe(3);
      expect(page.items.map((u) => [u.name, u.noteCount])).toEqual([
        ['Third', 1],
        ['Second', 0],
      ]);

      const next = userListSchema.parse(
        (await http().get('/api/users').query({ limit: 2, offset: 2 }).expect(200)).body,
      );
      expect(next.items.map((u) => [u.id, u.noteCount])).toEqual([[first.id, 2]]);
    });

    it('rejects an out-of-range limit', async () => {
      await http().get('/api/users').query({ limit: 1000 }).expect(400);
    });
  });

  describe('GET /api/users/:id', () => {
    it('returns the user with their notes, newest first', async () => {
      const user = await fx.user();
      const older = await fx.note(user.id, { title: 'Older' });
      const newer = await fx.note(user.id, { title: 'Newer' });

      const res = await http().get(`/api/users/${user.id}`).expect(200);
      const body = userWithNotesSchema.parse(res.body);
      expect(body.notes.map((n) => n.id)).toEqual([newer.id, older.id]);
    });

    it('returns 404 for an unknown id and 400 for a malformed one', async () => {
      await http().get(`/api/users/${MISSING_ID}`).expect(404);
      await http().get('/api/users/not-a-uuid').expect(400);
    });
  });

  describe('PATCH /api/users/:id', () => {
    it('updates the given fields and bumps updatedAt', async () => {
      const user = await fx.user({ bio: 'Old bio' });
      const res = await http()
        .patch(`/api/users/${user.id}`)
        .send({ name: 'Renamed', bio: null })
        .expect(200);
      const updated = userSchema.parse(res.body);
      expect(updated).toMatchObject({ name: 'Renamed', bio: null, email: user.email });
      expect(Date.parse(updated.updatedAt)).toBeGreaterThan(user.updatedAt.getTime());
    });

    it('rejects an empty patch', async () => {
      const user = await fx.user();
      const res = await http().patch(`/api/users/${user.id}`).send({}).expect(400);
      expect(res.body.details.formErrors).toEqual(['Nothing to update']);
    });

    it('returns 409 when changing to an email that is taken', async () => {
      await fx.user({ email: 'taken@example.com' });
      const user = await fx.user();
      await http().patch(`/api/users/${user.id}`).send({ email: 'taken@example.com' }).expect(409);
    });

    it('returns 404 for an unknown id', async () => {
      await http().patch(`/api/users/${MISSING_ID}`).send({ name: 'X' }).expect(404);
    });
  });

  describe('DELETE /api/users/:id', () => {
    it('deletes the user and their notes', async () => {
      const user = await fx.user();
      await fx.note(user.id);
      const other = await fx.user();
      await fx.note(other.id);

      await http().delete(`/api/users/${user.id}`).expect(204);
      await http().get(`/api/users/${user.id}`).expect(404);
      expect(await fx.countNotes()).toBe(1);
    });

    it('returns 404 for an unknown id', async () => {
      await http().delete(`/api/users/${MISSING_ID}`).expect(404);
    });
  });
});
