import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { userSearchResponseSchema, type UserSearchResponse } from '@pg-search/shared';
import { PG_POOL } from '../src/db/db.module';
import { createTestApp, resetDatabase } from './app';
import { fixtures } from './fixtures';

describe('Search API (users by name)', () => {
  let app: INestApplication;
  let fx: ReturnType<typeof fixtures>;
  const http = () => request(app.getHttpServer());

  const search = async (params: Record<string, string | number>): Promise<UserSearchResponse> => {
    const res = await http().get('/api/search').query(params).expect(200);
    return userSearchResponseSchema.parse(res.body);
  };
  const names = (res: UserSearchResponse) => res.users.map((u) => u.name);
  /** Only the full-text hits (plain-word searches also return fuzzy ones, after them). */
  const fulltext = (res: UserSearchResponse) =>
    res.users.filter((u) => u.match === 'fulltext').map((u) => u.name);
  const fuzzy = (res: UserSearchResponse) =>
    res.users.filter((u) => u.match === 'fuzzy').map((u) => u.name);

  beforeAll(async () => {
    app = await createTestApp();
    fx = fixtures(app);
  });
  beforeEach(() => resetDatabase(app));
  afterAll(() => app.close());

  it('finds users by a word of their name, ignoring case, and shows the parsed tsquery', async () => {
    await fx.user({ name: 'Ada Lovelace' });
    await fx.user({ name: 'Grace Hopper' });

    const res = await search({ q: 'LOVELACE' });

    expect(names(res)).toEqual(['Ada Lovelace']);
    expect(res.query).toEqual({
      q: 'LOVELACE',
      tsquery: "'lovelace':*",
      fuzzy: { text: 'LOVELACE', threshold: 0.3 },
    });
    expect(res.total.users).toBe(1);
    expect(res.hint).toBeNull();
    expect(res.users[0]!.rank).toBeGreaterThan(0);
  });

  it('matches the beginning of each word', async () => {
    await fx.user({ name: 'Ada Lovelace' });
    await fx.user({ name: 'Adam Smith' });

    expect(fulltext(await search({ q: 'love' }))).toEqual(['Ada Lovelace']);
    expect(fulltext(await search({ q: 'ad' })).sort()).toEqual(['Ada Lovelace', 'Adam Smith']);
    expect(fulltext(await search({ q: 'ada lov' }))).toEqual(['Ada Lovelace']);
    // A prefix of the word, not any part of it (though trigrams find it, as a fuzzy match).
    const lace = await search({ q: 'lace' });
    expect(fulltext(lace)).toEqual([]);
    expect(fuzzy(lace)).toEqual(['Ada Lovelace']);
  });

  it('keeps names as written (simple configuration: no stemming, no stop words)', async () => {
    await fx.user({ name: 'Julia Roberts' });
    await fx.user({ name: 'Will Robert' });

    // "roberts" is not stemmed to "robert", so full text doesn't find "Robert".
    expect(fulltext(await search({ q: 'roberts' }))).toEqual(['Julia Roberts']);
    // "Will" is a stop word in english, but a name here.
    expect(fulltext(await search({ q: 'will' }))).toEqual(['Will Robert']);
  });

  it('accepts accented letters, and splits words the way the parser does', async () => {
    await fx.user({ name: 'Antonín Dvořák' });
    await fx.user({ name: "Conan O'Brien" });

    expect(names(await search({ q: 'dvoř' }))).toEqual(['Antonín Dvořák']);
    expect(names(await search({ q: "o'bri" }))).toEqual(["Conan O'Brien"]);
  });

  it('ANDs words by default, and supports "or" and -exclude', async () => {
    await fx.user({ name: 'Ada Lovelace' });
    await fx.user({ name: 'Ada Smith' });
    await fx.user({ name: 'Grace Hopper' });

    expect(fulltext(await search({ q: 'ada smith' }))).toEqual(['Ada Smith']);
    expect(names(await search({ q: 'lovelace or hopper' })).sort()).toEqual([
      'Ada Lovelace',
      'Grace Hopper',
    ]);
    const excluded = await search({ q: 'ada -smi' });
    expect(names(excluded)).toEqual(['Ada Lovelace']);
    expect(excluded.query.tsquery).toBe("'ada':* & !'smi':*");
  });

  it('searches the name only, not the email or bio', async () => {
    await fx.user({ name: 'Ada Lovelace', email: 'countess@example.com', bio: 'Wrote programs' });

    expect(names(await search({ q: 'countess' }))).toEqual([]);
    expect(names(await search({ q: 'programs' }))).toEqual([]);
  });

  it('ranks a name that repeats the word above one that has it once', async () => {
    await fx.user({ name: 'Anna Smith' });
    await fx.user({ name: 'Anna Anna Jones' });

    const res = await search({ q: 'anna' });

    expect(names(res)).toEqual(['Anna Anna Jones', 'Anna Smith']);
    expect(res.users[0]!.rank).toBeGreaterThan(res.users[1]!.rank);
  });

  it('keeps the vector in sync when a name changes (generated column)', async () => {
    const user = await fx.user({ name: 'Ada Lovelace' });
    await http().patch(`/api/users/${user.id}`).send({ name: 'Ada Byron' }).expect(200);

    expect(names(await search({ q: 'lovelace' }))).toEqual([]);
    expect(names(await search({ q: 'byron' }))).toEqual(['Ada Byron']);
  });

  it('pages through results with a total', async () => {
    for (const first of ['Ann', 'Bea', 'Cid', 'Dot', 'Eve']) {
      await fx.user({ name: `${first} Miller` });
    }

    const page = await search({ q: 'miller', limit: 2, offset: 2 });

    expect(page.total.users).toBe(5);
    // Equal ranks fall back to name order, so pages are stable.
    expect(names(page)).toEqual(['Cid Miller', 'Dot Miller']);
    expect(page).toMatchObject({ limit: 2, offset: 2 });
  });

  it('returns a hint, not an error, for an empty query', async () => {
    await fx.user({ name: 'Ada Lovelace' });

    const res = await search({ q: '   ' });

    expect(res.users).toEqual([]);
    expect(res.hint).toMatch(/type a name/i);
    expect(res.debug.sql).toEqual([]);
  });

  it('returns a hint for a query with no words, without searching', async () => {
    await fx.user({ name: 'Ada Lovelace' });

    const res = await search({ q: '-- !! **' });

    expect(res.query.tsquery).toBe('');
    expect(res.users).toEqual([]);
    expect(res.hint).toMatch(/letter or digit/);
    expect(res.debug.sql).toEqual([]);
  });

  it('turns tsquery syntax that a user types into plain words, instead of failing', async () => {
    await fx.user({ name: 'Ada Lovelace' });

    const res = await search({ q: "ada:* & (lov | !') <->" });

    expect(names(res)).toEqual(['Ada Lovelace']);
    expect(res.query.tsquery).toBe("'ada':* & 'lov':*");
  });

  it('shows the SQL it ran, with the input bound as a parameter', async () => {
    const res = await search({ q: "o'brien; drop table users" });

    const statements = res.debug.sql.map((s) => s.text).join('\n');
    expect(statements).toContain('to_tsquery($1::regconfig, $2) AS "query"');
    expect(statements).toContain('@@ "query"');
    expect(statements).toContain('<<% "users"."name"');
    expect(statements).not.toMatch(/drop/i);
    const hits = res.debug.sql.find((s) => s.text.includes('limit'))!;
    // The values only ever travel as parameters.
    expect(hits.params).toEqual(
      expect.arrayContaining([
        'simple',
        '(o:* & brien:*) & drop:* & table:* & users:*',
        'o brien drop table users',
        20,
      ]),
    );
    expect(res.debug.tookMs).toBeGreaterThanOrEqual(0);
  });

  it('answers with both GIN indexes: full text and trigrams (BitmapOr)', async () => {
    await fx.user({ name: 'Ada Lovelace' });
    const { debug } = await search({ q: 'ada' });
    const hits = debug.sql.find((stmt) => stmt.text.includes('limit'))!;

    // A tiny table is cheaper to scan sequentially, so rule that out to see the index plan.
    const client = await app.get<Pool>(PG_POOL, { strict: false }).connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL enable_seqscan = off');
      const plan = await client.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN ${hits.text}`,
        hits.params,
      );
      const text = plan.rows.map((r) => r['QUERY PLAN']).join('\n');
      expect(text).toMatch(/BitmapOr/);
      expect(text).toMatch(/Bitmap Index Scan on users_search_idx/);
      expect(text).toMatch(/Bitmap Index Scan on users_name_trgm_idx/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  describe('fuzzy matching (pg_trgm)', () => {
    it('finds a name despite typos, after the full-text matches', async () => {
      await fx.user({ name: 'Jess Emmerich' });
      await fx.user({ name: 'Grace Hopper' });

      const res = await search({ q: 'emerih' });

      expect(fulltext(res)).toEqual([]);
      expect(fuzzy(res)).toEqual(['Jess Emmerich']);
      expect(res.users[0]!.similarity).toBeGreaterThanOrEqual(0.3);
      expect(res.users[0]!.similarity).toBeLessThan(0.5); // below pg_trgm's default threshold
    });

    it('lists full-text matches before fuzzy ones', async () => {
      await fx.user({ name: 'Christopher Abbott' });
      await fx.user({ name: 'Kristopher Abbott' });

      const res = await search({ q: 'kristopher' });

      expect(res.users.map((u) => [u.name, u.match])).toEqual([
        ['Kristopher Abbott', 'fulltext'],
        ['Christopher Abbott', 'fuzzy'],
      ]);
    });

    it('orders fuzzy matches by similarity', async () => {
      await fx.user({ name: 'Lena Hickle' });
      await fx.user({ name: 'Greg Hickle-Stokes' });
      await fx.user({ name: 'Hiram Klein' });

      const res = await search({ q: 'hikle' });
      const sims = res.users.map((u) => u.similarity!);

      expect(names(res)).toContain('Lena Hickle');
      expect(sims).toEqual([...sims].sort((a, b) => b - a));
    });

    it('is off for short input and for queries with operators', async () => {
      await fx.user({ name: 'Ada Lovelace' });

      for (const q of ['ad', 'ada -smi', 'ada or grace']) {
        const res = await search({ q });
        expect(res.query.fuzzy).toBeNull();
        expect(res.users.every((u) => u.match === 'fulltext' && u.similarity === null)).toBe(true);
      }
    });

    it('sets the similarity threshold for its own transaction only', async () => {
      const { debug } = await search({ q: 'emerih' });
      expect(debug.sql.map((s) => s.text)).toContain(
        "SELECT set_config('pg_trgm.strict_word_similarity_threshold', $1, true)",
      );

      const db = app.get<Pool>(PG_POOL, { strict: false });
      const { rows } = await db.query<{ t: string }>(
        "SELECT current_setting('pg_trgm.strict_word_similarity_threshold') AS t",
      );
      expect(rows[0]!.t).toBe('0.5');
    });
  });

  it('rejects a query that is too long', async () => {
    await http()
      .get('/api/search')
      .query({ q: 'x'.repeat(501) })
      .expect(400);
  });
});
