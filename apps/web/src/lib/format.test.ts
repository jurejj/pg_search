import { describe, expect, it } from 'vitest';
import { formatRank } from './format';

describe('formatRank', () => {
  it('shows 4 decimals, and tiny ranks in scientific notation', () => {
    expect(formatRank(0.06079271)).toBe('0.0608');
    expect(formatRank(0)).toBe('0.0000');
    expect(formatRank(1e-20)).toBe('1e-20');
  });
});
