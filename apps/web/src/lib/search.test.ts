import { describe, expect, it } from 'vitest';
import { validateQuerySearch } from './search';

describe('validateQuerySearch', () => {
  it('keeps a trimmed q, and the page params', () => {
    expect(validateQuerySearch({ q: '  kris ', page: '2', size: '50' })).toEqual({
      q: 'kris',
      page: 2,
      size: 50,
    });
  });

  it('leaves out an empty or missing q, and defaults', () => {
    expect(validateQuerySearch({ q: '   ' })).toEqual({
      q: undefined,
      page: undefined,
      size: undefined,
    });
    expect(validateQuerySearch({})).toEqual({ q: undefined, page: undefined, size: undefined });
  });

  it('ignores a q that is not a string, and caps its length at 500', () => {
    expect(validateQuerySearch({ q: 42 }).q).toBeUndefined();
    expect(validateQuerySearch({ q: 'x'.repeat(600) }).q).toHaveLength(500);
  });
});
