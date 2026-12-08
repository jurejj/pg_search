const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const numberFormat = new Intl.NumberFormat('en');

export const formatDate = (iso: string): string => dateFormat.format(new Date(iso));
export const formatDateTime = (iso: string): string => dateTimeFormat.format(new Date(iso));
export const formatNumber = (n: number): string => numberFormat.format(n);

/** ts_rank values: 4 decimals, or scientific notation for the tiny ones (a NOT query gives 1e-20). */
export const formatRank = (rank: number): string =>
  rank !== 0 && Math.abs(rank) < 0.0001 ? rank.toExponential(0) : rank.toFixed(4);
