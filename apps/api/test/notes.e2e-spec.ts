import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { noteListItemSchema, noteListSchema, noteSchema } from '@pg-search/shared';
import { createTestApp, resetDatabase } from './app';
import { fixtures } from './fixtures';

const MISSING_ID = '01900000-0000-7000-8000-000000000000';

describe('Notes API', () => {
  let app: INestApplication;
  let fx: ReturnType<typeof fixtures>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    fx = fixtures(app);
  });
  beforeEach(() => resetDatabase(app));
  afterAll(() => app.close());

  describe('POST /api/notes', () => {
    it('creates a note, normalizing tags', async () => {
      const user = await fx.user();
      const res = await http()
        .post('/api/notes')
        .send({
          userId: user.id,
          title: ' Pasta ',
          body: 'Boil water.',
          tags: ['Cooking', 'cooking'],
        })
        .expect(201);
      expect(noteSchema.parse(res.body)).toMatchObject({
        userId: user.id,
        title: 'Pasta',
        body: 'Boil water.',
        tags: ['cooking'],
      });
    });

    it('defaults tags to an empty list', async () => {
      const user = await fx.user();
      const res = await http()
        .post('/api/notes')
        .send({ userId: user.id, title: 'T', body: 'B' })
        .expect(201);
      expect(res.body.tags).toEqual([]);
    });

    it('rejects invalid input with field errors', async () => {
      const res = await http()
        .post('/api/notes')
        .send({ userId: 'nope', title: '', body: '' })
        .expect(400);
      expect(Object.keys(res.body.details.fieldErrors).sort()).toEqual(['body', 'title', 'userId']);
    });

    it('returns 404 for an unknown user', async () => {
      const res = await http()
        .post('/api/notes')
        .send({ userId: MISSING_ID, title: 'T', body: 'B' })
        .expect(404);
      expect(res.body.message).toBe('User not found');
    });
  });

  describe('GET /api/notes', () => {
    it('lists notes newest first with their user, paginated', async () => {
      const ada = await fx.user({ name: 'Ada' });
      const bob = await fx.user({ name: 'Bob' });
      await fx.note(ada.id, { title: 'one' });
      await fx.note(bob.id, { title: 'two' });
      await fx.note(ada.id, { title: 'three' });

      const page = noteListSchema.parse(
        (await http().get('/api/notes').query({ limit: 2 }).expect(200)).body,
      );
      expect(page.total).toBe(3);
      expect(page.items.map((n) => [n.title, n.user.name])).toEqual([
        ['three', 'Ada'],
        ['two', 'Bob'],
      ]);
    });

    it('filters by userId', async () => {
      const ada = await fx.user();
      const bob = await fx.user();
      await fx.note(ada.id, { title: 'ada-1' });
      await fx.note(bob.id, { title: 'bob-1' });
      await fx.note(ada.id, { title: 'ada-2' });

      const page = noteListSchema.parse(
        (await http().get('/api/notes').query({ userId: ada.id }).expect(200)).body,
      );
      expect(page.total).toBe(2);
      expect(page.items.map((n) => n.title)).toEqual(['ada-2', 'ada-1']);
    });

    it('rejects a malformed userId filter', async () => {
      await http().get('/api/notes').query({ userId: 'x' }).expect(400);
    });
  });

  describe('GET /api/notes/:id', () => {
    it('returns the note with its user', async () => {
      const user = await fx.user({ name: 'Ada' });
      const note = await fx.note(user.id);
      const body = noteListItemSchema.parse(
        (await http().get(`/api/notes/${note.id}`).expect(200)).body,
      );
      expect(body).toMatchObject({ id: note.id, user: { id: user.id, name: 'Ada' } });
    });

    it('returns 404 for an unknown id', async () => {
      await http().get(`/api/notes/${MISSING_ID}`).expect(404);
    });
  });

  describe('PATCH /api/notes/:id', () => {
    it('updates the given fields and keeps the rest', async () => {
      const user = await fx.user();
      const note = await fx.note(user.id, { title: 'Old', body: 'Keep me', tags: ['a'] });
      const res = await http()
        .patch(`/api/notes/${note.id}`)
        .send({ title: 'New', tags: ['B', 'c'] })
        .expect(200);
      const updated = noteSchema.parse(res.body);
      expect(updated).toMatchObject({ title: 'New', body: 'Keep me', tags: ['b', 'c'] });
      expect(Date.parse(updated.updatedAt)).toBeGreaterThan(note.updatedAt.getTime());
    });

    it('rejects an empty patch and ignores userId', async () => {
      const user = await fx.user();
      const note = await fx.note(user.id);
      await http().patch(`/api/notes/${note.id}`).send({}).expect(400);
      // userId isn't a patchable field: it's stripped, leaving an empty patch.
      await http().patch(`/api/notes/${note.id}`).send({ userId: MISSING_ID }).expect(400);
    });

    it('returns 404 for an unknown id', async () => {
      await http().patch(`/api/notes/${MISSING_ID}`).send({ title: 'X' }).expect(404);
    });
  });

  describe('DELETE /api/notes/:id', () => {
    it('deletes only that note', async () => {
      const user = await fx.user();
      const a = await fx.note(user.id);
      await fx.note(user.id);
      await http().delete(`/api/notes/${a.id}`).expect(204);
      await http().get(`/api/notes/${a.id}`).expect(404);
      expect(await fx.countNotes()).toBe(1);
    });

    it('returns 404 for an unknown id', async () => {
      await http().delete(`/api/notes/${MISSING_ID}`).expect(404);
    });
  });
});
