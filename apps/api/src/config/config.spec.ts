import { loadConfig } from './config';

describe('loadConfig', () => {
  it('parses a valid environment and applies defaults', () => {
    expect(loadConfig({ DATABASE_URL: 'postgres://u:p@db:5432/x' })).toEqual({
      DATABASE_URL: 'postgres://u:p@db:5432/x',
      API_PORT: 3000,
    });
  });

  it('coerces API_PORT', () => {
    expect(loadConfig({ DATABASE_URL: 'postgres://db/x', API_PORT: '4000' }).API_PORT).toBe(4000);
  });

  it('fails fast when DATABASE_URL is missing', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
