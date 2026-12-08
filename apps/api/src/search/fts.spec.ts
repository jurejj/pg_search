import { fuzzyText, prefixQuery } from './fts';

describe('prefixQuery', () => {
  it.each([
    ['jur', 'jur:*'],
    ['  kri   obe ', 'kri:* & obe:*'],
    ['ada or grace', 'ada:* | grace:*'],
    ['ada OR grace smith', 'ada:* | grace:* & smith:*'],
    ['kris -smith', 'kris:* & !smith:*'],
    ["o'brien", '(o:* & brien:*)'],
    ['may-jones', '(may:* & jones:*)'],
    ['Dvořák', 'Dvořák:*'],
    ['agent007', 'agent007:*'],
  ])('%j → %j', (input, expected) => {
    expect(prefixQuery(input)).toBe(expected);
  });

  it('ignores stray "or"s', () => {
    expect(prefixQuery('or ada or or grace or')).toBe('ada:* | grace:*');
  });

  it('drops tsquery syntax a user types, so the result always parses', () => {
    // Only a leading "-" negates; "!" and the other operators are just dropped.
    expect(prefixQuery("a:* & b' | !( c) <-> 'd")).toBe('a:* & b:* & c:* & d:*');
    expect(prefixQuery("'); DROP TABLE users; --")).toBe('DROP:* & TABLE:* & users:*');
  });

  it('returns an empty string when there are no words', () => {
    expect(prefixQuery('')).toBe('');
    expect(prefixQuery(' -- !! ** ')).toBe('');
    expect(prefixQuery('or')).toBe('');
  });
});

describe('fuzzyText', () => {
  it.each([
    ['emerih', 'emerih'],
    ['  jess   emerih ', 'jess emerih'],
    ["o'brien", 'o brien'],
    ['Dvořák', 'Dvořák'],
  ])('%j → %j', (input, expected) => {
    expect(fuzzyText(input)).toBe(expected);
  });

  it('is off (null) for queries with operators, or shorter than 3 characters', () => {
    expect(fuzzyText('kris -smith')).toBeNull();
    expect(fuzzyText('ada or grace')).toBeNull();
    expect(fuzzyText('ad')).toBeNull();
    expect(fuzzyText('!!')).toBeNull();
  });
});
