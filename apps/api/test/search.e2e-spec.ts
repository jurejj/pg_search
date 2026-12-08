import type { INestApplication } from '@nestjs/common';
import type { Pool } from 'pg';
import request from 'supertest';
import { searchResponseSchema, type SearchResponse } from '@pg-search/shared';
import { PG_POOL } from '../src/db/db.module';
import { createTestApp, resetDatabase } from './app';
import { fixtures } from './fixtures';

describe('Search API (users by name)', () => {
  let app: INestApplication;
  let fx: ReturnType<typeof fixtures>;
  const http = () => request(app.getHttpServer());

  const search = async (params: Record<string, string | number>): Promise<SearchResponse> => {
    const res = await http().get('/api/search').query(params).expect(200);
    return searchResponseSchema.parse(res.body);
  };
  const names = (res: SearchResponse) => res.users.map((u) => u.name);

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
    expect(res.query).toEqual({ q: 'LOVELACE', tsquery: "'lovelac'" });
    expect(res.total.users).toBe(1);
    expect(res.hint).toBeNull();
    expect(res.users[0]!.rank).toBeGreaterThan(0);
  });

  it('stems words with the english configuration, so "robert" finds "Roberts"', async () => {
    await fx.user({ name: 'Julia Roberts' });

    expect(names(await search({ q: 'robert' }))).toEqual(['Julia Roberts']);
  });

  it('matches whole words only, not prefixes', async () => {
    await fx.user({ name: 'Ada Lovelace' });

    expect(names(await search({ q: 'love' }))).toEqual([]);
  });

  it('supports websearch syntax: AND by default, "or", and -exclude', async () => {
    await fx.user({ name: 'Ada Lovelace' });
    await fx.user({ name: 'Ada Smith' });
    await fx.user({ name: 'Grace Hopper' });

    expect(names(await search({ q: 'ada smith' }))).toEqual(['Ada Smith']);
    expect(names(await search({ q: 'lovelace or hopper' })).sort()).toEqual([
      'Ada Lovelace',
      'Grace Hopper',
    ]);
    const excluded = await search({ q: 'ada -smith' });
    expect(names(excluded)).toEqual(['Ada Lovelace']);
    expect(excluded.query.tsquery).toBe("'ada' & !'smith'");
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

  it('returns a hint for a query of only stop words, without searching', async () => {
    await fx.user({ name: 'The Who' });

    const res = await search({ q: 'the' });

    expect(res.query.tsquery).toBe('');
    expect(res.users).toEqual([]);
    expect(res.hint).toMatch(/stop words/);
    expect(res.debug.sql).toHaveLength(1);
  });

  it('shows the SQL it ran, with the input bound as a parameter', async () => {
    const res = await search({ q: "o'brien; drop table users" });

    const statements = res.debug.sql.map((s) => s.text).join('\n');
    expect(statements).toContain('websearch_to_tsquery($1::regconfig, $2) AS "query"');
    expect(statements).toContain('@@ "query"');
    expect(statements).not.toContain('drop table');
    expect(res.debug.sql[1]!.params).toEqual(['english', "o'brien; drop table users", 20]);
    expect(res.debug.tookMs).toBeGreaterThanOrEqual(0);
  });

  it('answers the search with the GIN index (Bitmap Index Scan on users_search_idx)', async () => {
    await fx.user({ name: 'Ada Lovelace' });
    const { debug } = await search({ q: 'ada' });
    const hits = debug.sql[1]!;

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
      expect(text).toMatch(/Bitmap Index Scan on users_search_idx/);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('rejects a query that is too long', async () => {
    await http()
      .get('/api/search')
      .query({ q: 'x'.repeat(501) })
      .expect(400);
  });
});
