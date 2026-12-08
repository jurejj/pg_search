import { generateDataset, REFERENCE_DATE, THEMES } from './dataset';

describe('generateDataset', () => {
  const dataset = generateDataset({ users: 500, seed: 42 });

  it('is deterministic for the same seed and size', () => {
    const first = JSON.stringify(generateDataset({ users: 50, seed: 7 }));
    const second = JSON.stringify(generateDataset({ users: 50, seed: 7 }));
    expect(second).toBe(first);
  });

  it('changes with the seed', () => {
    const a = generateDataset({ users: 20, seed: 1 });
    const b = generateDataset({ users: 20, seed: 2 });
    expect(a.users.map((u) => u.email)).not.toEqual(b.users.map((u) => u.email));
  });

  it('creates the requested number of users with unique example.* emails', () => {
    expect(dataset.users).toHaveLength(500);
    const emails = dataset.users.map((u) => u.email);
    expect(new Set(emails).size).toBe(emails.length);
    const bad = emails.filter((e) => !/^[a-z]+\.[a-z]+\.\d+@example\.(com|org|net)$/.test(e));
    expect(bad).toEqual([]);
  });

  it('spreads notes unevenly: some users have none, some have hundreds', () => {
    const perUser = new Array<number>(dataset.users.length).fill(0);
    for (const note of dataset.notes) perUser[note.userIndex]! += 1;
    expect(perUser.filter((n) => n === 0).length).toBeGreaterThan(0);
    expect(Math.max(...perUser)).toBeGreaterThanOrEqual(200);
    expect(dataset.notes.length).toBeGreaterThan(20_000);
  });

  it('only references existing users', () => {
    const bad = dataset.notes.filter((n) => n.userIndex < 0 || n.userIndex >= dataset.users.length);
    expect(bad).toEqual([]);
  });

  it('keeps dates consistent: notes after signup, updates after creation, none in the future', () => {
    const now = REFERENCE_DATE.getTime();
    const badUsers = dataset.users.filter(
      (u) => u.updatedAt < u.createdAt || u.updatedAt.getTime() > now,
    );
    const badNotes = dataset.notes.filter(
      (n) =>
        n.createdAt < dataset.users[n.userIndex]!.createdAt ||
        n.updatedAt < n.createdAt ||
        n.updatedAt.getTime() > now,
    );
    expect(badUsers).toEqual([]);
    expect(badNotes).toEqual([]);
  });

  it('gives every note a theme tag first and unique lowercase tags', () => {
    const themes: readonly string[] = THEMES;
    const bad = dataset.notes.filter(
      (n) =>
        !themes.includes(n.tags[0] ?? '') ||
        new Set(n.tags).size !== n.tags.length ||
        n.tags.some((t) => t !== t.toLowerCase()),
    );
    expect(bad).toEqual([]);
  });

  it('never repeats a sentence within a note', () => {
    const bad = dataset.notes.filter((n) => {
      const sentences = n.body.split(/(?<=[.!?])\s+/).filter(Boolean);
      return new Set(sentences).size !== sentences.length;
    });
    expect(bad).toEqual([]);
  });

  it('fits the API limits for titles, bodies and tags', () => {
    const badNotes = dataset.notes.filter(
      (n) => !n.title || n.title.length > 200 || n.body.length > 20_000 || n.tags.length > 20,
    );
    expect(badNotes).toEqual([]);
    expect(dataset.users.filter((u) => u.name.length > 200)).toEqual([]);
  });
});
