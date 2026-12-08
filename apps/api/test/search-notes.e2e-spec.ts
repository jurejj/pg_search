import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import {
  noteSearchResponseSchema,
  userSearchResponseSchema,
  type NoteSearchResponse,
} from '@pg-search/shared';
import { PG_POOL } from '../src/db/db.module';
import { createTestApp, resetDatabase } from './app';
import { fixtures } from './fixtures';

/** Notes are searched by their author's name, with the same logic as the user search. */
describe('Search API (notes by author name)', () => {
  let app: INestApplication;
  let fx: ReturnType<typeof fixtures>;
  const http = () => request(app.getHttpServer());

  const search = async (params: Record<string, string | number>): Promise<NoteSearchResponse> => {
    const res = await http().get('/api/search/notes').query(params).expect(200);
    return noteSearchResponseSchema.parse(res.body);
  };
  const titles = (res: NoteSearchResponse) => res.notes.map((n) => n.title);
  const at = (day: number) => new Date(Date.UTC(2026, 0, day));

  beforeAll(async () => {
    app = await createTestApp();
    fx = fixtures(app);
  });
  beforeEach(() => resetDatabase(app));
  afterAll(() => app.close());

  it("finds a user's notes by a prefix of their name, newest first, with the author", async () => {
    const ada = await fx.user({ name: 'Ada Lovelace' });
    await fx.note(ada.id, { title: 'Older', createdAt: at(1) });
    await fx.note(ada.id, { title: 'Newer', createdAt: at(2) });
    const grace = await fx.user({ name: 'Grace Hopper' });
    await fx.note(grace.id, { title: 'Not hers' });

    const res = await search({ q: 'lov' });

    expect(titles(res)).toEqual(['Newer', 'Older']);
    expect(res.total.notes).toBe(2);
    expect(res.query.tsquery).toBe("'lov':*");
    expect(res.notes[0]).toMatchObject({
      userId: ada.id,
      user: { id: ada.id, name: 'Ada Lovelace' },
      match: 'fulltext',
    });
    expect(res.notes[0]!.rank).toBeGreaterThan(0);
  });

  it('searches the author name only, not the title, body or tags', async () => {
    const ada = await fx.user({ name: 'Ada Lovelace' });
    await fx.note(ada.id, { title: 'Grace notes', body: 'About grace', tags: ['grace'] });

    const res = await search({ q: 'grace' });

    expect(res.notes).toEqual([]);
    expect(res.total.notes).toBe(0);
  });

  it("finds an author's notes despite a typo in the name (fuzzy)", async () => {
    const jess = await fx.user({ name: 'Jess Emmerich' });
    await fx.note(jess.id, { title: 'Trip' });

    const res = await search({ q: 'emerih' });

    expect(titles(res)).toEqual(['Trip']);
    expect(res.notes[0]).toMatchObject({ match: 'fuzzy', user: { name: 'Jess Emmerich' } });
    expect(res.notes[0]!.similarity).toBeGreaterThanOrEqual(0.3);
    expect(res.query.fuzzy).toEqual({ text: 'emerih', threshold: 0.3 });
  });

  it('orders by author (full text, then fuzzy, then name), then newest note first', async () => {
    const kristopher = await fx.user({ name: 'Kristopher Abbott' });
    const christopher = await fx.user({ name: 'Christopher Abbott' });
    const kristopherB = await fx.user({ name: 'Kristopher Bell' });
    await fx.note(christopher.id, { title: 'C1', createdAt: at(9) });
    await fx.note(kristopherB.id, { title: 'B1', createdAt: at(1) });
    await fx.note(kristopher.id, { title: 'A1', createdAt: at(1) });
    await fx.note(kristopher.id, { title: 'A2', createdAt: at(2) });

    const res = await search({ q: 'kristopher' });

    // Same rank for both full-text authors, so by name: Abbott before Bell. The fuzzy author
    // (Christopher) comes last even though their note is the newest.
    expect(titles(res)).toEqual(['A2', 'A1', 'B1', 'C1']);
    expect(res.notes.map((n) => n.match)).toEqual(['fulltext', 'fulltext', 'fulltext', 'fuzzy']);
  });

  it('finds the same authors as the user search', async () => {
    for (const name of [
      'Ada Lovelace',
      'Adam Smith',
      'Grace Hopper',
      'Jess Emmerich',
      'Ada Byron',
    ]) {
      const user = await fx.user({ name });
      await fx.note(user.id);
    }
    const silent = await fx.user({ name: 'Ada Quiet' }); // matches, but has no notes
    expect(silent.id).toBeDefined();

    for (const q of ['ada', 'ada -smi', 'lovelace or hopper', 'emerih', 'adam smith']) {
      const users = userSearchResponseSchema.parse(
        (await http().get('/api/search').query({ q }).expect(200)).body,
      );
      const notes = await search({ q });
      const withNotes = users.users.filter((u) => u.name !== 'Ada Quiet');
      expect(notes.notes.map((n) => n.user.id)).toEqual(withNotes.map((u) => u.id));
      expect(notes.notes.map((n) => n.match)).toEqual(withNotes.map((u) => u.match));
    }
  });

  it('supports -exclude and "or", like the user search', async () => {
    const ada = await fx.user({ name: 'Ada Lovelace' });
    const adaS = await fx.user({ name: 'Ada Smith' });
    const grace = await fx.user({ name: 'Grace Hopper' });
    await fx.note(ada.id, { title: 'Lovelace note' });
    await fx.note(adaS.id, { title: 'Smith note' });
    await fx.note(grace.id, { title: 'Hopper note' });

    expect(titles(await search({ q: 'ada -smi' }))).toEqual(['Lovelace note']);
    expect(titles(await search({ q: 'smith or hopper' })).sort()).toEqual([
      'Hopper note',
      'Smith note',
    ]);
  });

  it('pages through notes, counting notes (not authors) in the total', async () => {
    const ada = await fx.user({ name: 'Ada Lovelace' });
    for (let day = 1; day <= 5; day++) {
      await fx.note(ada.id, { title: `N${day}`, createdAt: at(day) });
    }

    const page = await search({ q: 'ada', limit: 2, offset: 2 });

    expect(page.total.notes).toBe(5);
    expect(titles(page)).toEqual(['N3', 'N2']);
    expect(page).toMatchObject({ limit: 2, offset: 2 });
  });

  it("follows the author's current name", async () => {
    const user = await fx.user({ name: 'Ada Lovelace' });
    await fx.note(user.id, { title: 'Hers' });
    await http().patch(`/api/users/${user.id}`).send({ name: 'Ada Byron' }).expect(200);

    expect(titles(await search({ q: 'byron' }))).toEqual(['Hers']);
    expect((await search({ q: 'lovelace' })).notes.filter((n) => n.match === 'fulltext')).toEqual(
      [],
    );
  });

  it('returns a hint, not an error, for an empty query or one with no words', async () => {
    const empty = await search({ q: '' });
    expect(empty).toMatchObject({ notes: [], total: { notes: 0 } });
    expect(empty.hint).toMatch(/type a name/i);

    const noWords = await search({ q: '!!!' });
    expect(noWords.notes).toEqual([]);
    expect(noWords.hint).toMatch(/letter or digit/);
  });

  it('joins notes to users in SQL, with the input bound as parameters', async () => {
    const res = await search({ q: "o'brien; drop table notes" });

    const hits = res.debug.sql.find((s) => s.text.includes('limit'))!;
    expect(hits.text).toContain(
      'from "notes" inner join "users" on "users"."id" = "notes"."user_id"',
    );
    expect(hits.text).toContain('"users"."search_vector" @@ "query"');
    expect(hits.text).toContain('<<% "users"."name"');
    expect(res.debug.sql.map((s) => s.text).join('\n')).not.toMatch(/drop/i);
    expect(hits.params).toEqual(
      expect.arrayContaining([
        '(o:* & brien:*) & drop:* & table:* & notes:*',
        'o brien drop table notes',
      ]),
    );
  });

  it('can find the authors with both name indexes, then their notes by notes_user_id_idx', async () => {
    const ada = await fx.user({ name: 'Ada Lovelace' });
    await fx.note(ada.id);
    const { debug } = await search({ q: 'ada' });
    const hits = debug.sql.find((s) => s.text.includes('limit'))!;

    // On tiny tables, scanning everything is cheaper, so rule that out to see the index plan.
    const client = await app.get<Pool>(PG_POOL, { strict: false }).connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL enable_seqscan = off');
      await client.query('SET LOCAL enable_indexscan = off');
      const plan = await client.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN ${hits.text}`,
        hits.params,
      );
      const text = plan.rows.map((r) => r['QUERY PLAN']).join('\n');
      expect(text).toMatch(/BitmapOr/);
      expect(text).toMatch(/Bitmap Index Scan on users_search_idx/);
      expect(text).toMatch(/Bitmap Index Scan on users_name_trgm_idx/);
      expect(text).toMatch(/Bitmap Index Scan on notes_user_id_idx/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('rejects a query that is too long', async () => {
    await http()
      .get('/api/search/notes')
      .query({ q: 'x'.repeat(501) })
      .expect(400);
  });
});
